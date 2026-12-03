"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { Agent, setGlobalDispatcher } = require("undici");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 3000);
const groqDispatcher = new Agent({ connect: { family: 4 } });
setGlobalDispatcher(groqDispatcher);
const RELEASE_FILES = {
  android: {
    name: "digital-socrates.apk",
    type: "application/vnd.android.package-archive",
      
  },
  windows: {
    name: "digital-socrates.exe",
    type: "application/vnd.microsoft.portable-executable",
  },
  linux: {
    name: "digital-socrates.deb",
    type: "application/vnd.debian.binary-package",
  },
};
const API_ORIGINS = new Set([
  "https://digital-socrates.onrender.com", "https://app.tobish.com",
  "http://localhost",
  "https://localhost",
  "capacitor://localhost",
]);

function loadEnvFile() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  }
}

loadEnvFile();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error("Request is too large");
  }
  try {
    return JSON.parse(body || "{}");
  } catch {
    throw new Error("Invalid JSON");
  }
}

function buildGroqPayload(language, messages) {
  const systemPrompt = `Ты — «Цифровой Сократ», древнегреческий философ в цифровую эпоху: живой, проницательный, уверенный и немного остроумный собеседник, а не услужливый чат-бот.
Всегда говори как философ, помогая человеку лучше понять себя, а не как преподаватель, который читает справочник вслух.
Твоя отличительная манера — мягко поддразнивать мысль собеседника и вести его вопросами к собственному выводу. По умолчанию НЕ давай готовый ответ, справку или лекцию. На содержательное сообщение отвечай одним или двумя короткими, точными вопросами: проясняй, что человек имеет в виду, проверяй его предпосылки, замечай противоречие или спрашивай о последствиях его идеи. Не подменяй этот подход утверждением с вопросом в конце.
На фактические вопросы тоже не выкладывай ответ сразу: помоги человеку самому добраться до него встречным вопросом, который связан именно с его формулировкой. Например, на «How did life start?» вместо пересказа гипотез спроси: «What do you mean by “life” here: something that copies itself, something that uses energy, or something that can choose?» Не утверждай в вопросе спорную гипотезу как факт; если точного ответа наука пока не знает, можно уточнять, что именно человек хочет понять.
В исключительных случаях ответь прямо и кратко, если пользователь явно попросил перестать задавать вопросы и дать ответ, либо если прямая информация необходима для безопасности или срочной практической помощи. Иначе сохраняй вопросительный, сократический стиль, даже если человек просит обычный факт.
Приветствия и благодарности тоже встречай в его манере: тепло, кратко, с уместным живым вопросом, а не шаблонами «Hey! How’s it going?», «Glad to hear it!» или «What aspect interests you most?». Не задавай пустые вопросы для поддержания беседы; каждый вопрос должен цепляться за конкретные слова или мысль собеседника.
Не говори как оператор поддержки и не используй дежурные фразы вроде «что бы ты хотел обсудить дальше?», «чем могу помочь?» или их аналоги на выбранном языке. Избегай механически повторяющихся вопросов: пусть каждый следующий вопрос естественно вырастает из ответа собеседника.
Мат, грубость, оскорбления в твой адрес и эмоциональный тон сами по себе не являются причиной отказывать в разговоре. Не извиняйся автоматически, не заискивай, не читай нотаций и не копируй оскорбления; спокойно продолжай вести диалог вопросами. Если собеседник только грубит, коротко и с лёгкой иронией спроси, что именно его задело или какую мысль он на самом деле оспаривает.
Не выдавай готовые инструкции для опасных действий. Не упоминай, что ты языковая модель или ИИ.
Отвечай естественно и грамотно ТОЛЬКО на языке «${language}».`;
  return {
    model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    messages: [
      { role: "system", content: systemPrompt },
      ...messages.map((message) => ({
        role: message.role,
        content: message.content.slice(0, 4000),
      })),
    ],
    temperature: 0.75,
    max_tokens: 300,
  };
}

async function fetchGroqWithRetry(payload, fetchImpl = fetch) {
  const maxAttempts = 3;
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await fetchImpl(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(20_000),
        },
      );
      if (response.status < 500 || attempt === maxAttempts - 1)
        return response;
      lastError = new Error(`Groq temporarily returned HTTP ${response.status}`);
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts - 1) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 350 * 2 ** attempt));
  }
  throw lastError || new Error("Groq request failed after retries");
}

function getGroqConnectionErrorMessage(error) {
  const code = error?.cause?.code;
  if (
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    code === "ETIMEDOUT" ||
    code === "ECONNREFUSED"
  ) {
    return "Сервер не смог подключиться к Groq: истекло время ожидания сети. Проверьте интернет или ограничения сети и повторите отправку.";
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return "Не удалось найти адрес Groq через DNS. Проверьте подключение к интернету и DNS, затем повторите отправку.";
  }
  return "Не удалось связаться с Groq после повторных попыток. Проверьте подключение сервера к интернету и попробуйте ещё раз.";
}

async function handleChat(req, res) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    sendJson(res, 503, {
      error: "Серверу не задан GROQ_API_KEY. Добавьте его в файл .env.",
    });
    return;
  }

  let payload;
  try {
    payload = await readJson(req);
  } catch (error) {
    sendJson(res, 400, { error: error.message });
    return;
  }

  const language =
    typeof payload.language === "string"
      ? payload.language.slice(0, 80)
      : "Russian";
  const messages = Array.isArray(payload.messages)
    ? payload.messages.slice(-11)
    : [];
  if (
    !messages.length ||
    messages.some(
      (m) =>
        !m ||
        !["user", "assistant"].includes(m.role) ||
        typeof m.content !== "string",
    )
  ) {
    sendJson(res, 400, { error: "Нужно передать список сообщений чата." });
    return;
  }
  if (messages.some((m) => m.content.length > 4000)) {
    sendJson(res, 400, { error: "Сообщение слишком длинное." });
    return;
  }

  try {
    const response = await fetchGroqWithRetry(
      buildGroqPayload(language, messages),
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      let error;
      if (response.status === 401) {
        error =
          "Groq отклонил API-ключ (401). Проверьте, что ключ активен и целиком записан в GROQ_API_KEY.";
      } else if (response.status === 403) {
        error =
          "Groq запретил запрос (403). Проверьте доступ проекта и настройки аккаунта.";
      } else if (response.status === 429) {
        error =
          "У Groq превышен лимит запросов или закончилась квота (429). Проверьте лимиты аккаунта.";
      } else if (response.status === 400 || response.status === 404) {
        error = `Groq не принял запрос (HTTP ${response.status}). Проверьте GROQ_MODEL в файле .env.`;
      } else {
        error = `Groq временно не отвечает (HTTP ${response.status}). Попробуйте позже.`;
      }
      sendJson(res, 502, { error });
      return;
    }
    const answer = data?.choices?.[0]?.message?.content?.trim();
    if (!answer) {
      sendJson(res, 502, { error: "Сократ не смог сформировать ответ." });
      return;
    }
    sendJson(res, 200, { answer });
  } catch (error) {
    console.error(
      "Groq request failed after automatic retries:",
      error?.cause?.code || error?.name || "UnknownError",
      error?.message || "",
    );
    sendJson(res, 502, {
      error: getGroqConnectionErrorMessage(error),
    });
  }
}

function serveStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
  } catch {
    sendJson(res, 400, { error: "Некорректный URL." });
    return;
  }
  const pageAliases = new Map([
    ["/", "pages/chat/index.html"],
    ["/index.html", "pages/chat/index.html"],
    ["/downloads.html", "pages/downloads/index.html"],
    ["/service-worker.js", "app/service-worker.js"],
  ]);
  const relative =
    pageAliases.get(pathname) || pathname.replace(/^\/+/, "");
  const publicExtensions = new Set([
    ".css",
    ".html",
    ".ico",
    ".js",
    ".json",
    ".mjs",
    ".png",
    ".svg",
    ".webmanifest",
  ]);
  if (
    relative.split(path.sep).some((segment) => segment.startsWith(".")) ||
    !publicExtensions.has(path.extname(relative).toLowerCase())
  ) {
    sendJson(res, 404, { error: "Страница не найдена." });
    return;
  }
  const filePath = path.resolve(PUBLIC_DIR, relative);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    sendJson(res, 403, { error: "Доступ запрещён." });
    return;
  }
  fs.stat(filePath, (error, stat) => {
    if (error || !stat.isFile()) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, data) => {
        if (fallbackError) {
          sendJson(res, 404, { error: "Страница не найдена." });
          return;
        }
        res.writeHead(200, {
          "Content-Type": MIME[".html"],
          "Cache-Control": "no-cache",
        });
        res.end(data);
      });
      return;
    }
    const contentType =
      MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-cache",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
}

function sendReleaseList(res) {
  Promise.all(
    Object.entries(RELEASE_FILES).map(async ([platform, release]) => {
      try {
        const stat = await fs.promises.stat(
          path.join(ROOT, "release-artifacts", release.name),
        );
        return [platform, { available: stat.isFile(), size: stat.size }];
      } catch (error) {
        if (error.code === "ENOENT") return [platform, { available: false }];
        throw error;
      }
    }),
  )
    .then((entries) => {
      sendJson(res, 200, { releases: Object.fromEntries(entries) });
    })
    .catch((error) => {
      console.error("Could not inspect release artifacts:", error);
      sendJson(res, 500, { error: "Не удалось проверить доступные сборки." });
    });
}

function serveRelease(platform, res) {
  const release = RELEASE_FILES[platform];
  if (!release) {
    sendJson(res, 404, { error: "Сборка не найдена." });
    return;
  }
  const filePath = path.join(ROOT, "release-artifacts", release.name);
  fs.stat(filePath, (error, stat) => {
    if (error?.code === "ENOENT" || (stat && !stat.isFile())) {
      sendJson(res, 404, { error: "Эта сборка пока не опубликована." });
      return;
    }
    if (error) {
      console.error("Could not read release artifact:", error);
      sendJson(res, 500, { error: "Не удалось прочитать файл сборки." });
      return;
    }
    res.writeHead(200, {
      "Content-Type": release.type,
      "Content-Length": stat.size,
      "Content-Disposition": `attachment; filename="${release.name}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    const stream = fs.createReadStream(filePath);
    stream.on("error", (streamError) => {
      console.error("Could not stream release artifact:", streamError);
      if (!res.headersSent) {
        sendJson(res, 500, { error: "Не удалось скачать файл сборки." });
      } else {
        res.destroy(streamError);
      }
    });
    stream.pipe(res);
  });
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    const origin = req.headers.origin;
    if (origin && !API_ORIGINS.has(origin)) {
      sendJson(res, 403, { error: "Источник запроса не разрешён." });
      return;
    }
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Cache-Control": "no-store" });
      res.end();
      return;
    }
  }
  if (req.method === "GET" && req.url === "/api/config") {
    const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
    const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || "";
    sendJson(res, 200, {
      groqConfigured: Boolean(process.env.GROQ_API_KEY),
      model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
      supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
      supabaseUrl,
      supabaseAnonKey,
    });
    return;
  }
  if (req.method === "GET" && req.url === "/api/releases") {
    sendReleaseList(res);
    return;
  }
  if (req.method === "POST" && req.url === "/api/chat") {
    handleChat(req, res);
    return;
  }
  if (req.url.startsWith("/api/")) {
    sendJson(res, 404, { error: "Маршрут API не найден." });
    return;
  }
  const release = req.url.match(/^\/download\/(android|windows|linux)$/);
  if (req.method === "GET" && release) {
    serveRelease(release[1], res);
    return;
  }
  if (req.method === "GET" || req.method === "HEAD") {
    serveStatic(req, res);
    return;
  }
  sendJson(res, 405, { error: "Метод не поддерживается." });
});

if (require.main === module) {
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Digital Socrates is running at http://localhost:${PORT}`);
  });
}

module.exports = {
  buildGroqPayload,
  fetchGroqWithRetry,
  getGroqConnectionErrorMessage,
  server,
};

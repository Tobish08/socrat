"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  buildGroqPayload,
  fetchGroqWithRetry,
  getGroqConnectionErrorMessage,
  server,
} = require("../server/server.js");

test("keeps rude user wording and asks Socrates to respond calmly", () => {
  const rudeMessage = "You are an idiot. Answer my question.";
  const payload = buildGroqPayload("English", [
    { role: "user", content: rudeMessage },
  ]);

  assert.equal(payload.messages[1].content, rudeMessage);
  assert.match(payload.messages[0].content, /не являются причиной отказывать в разговоре/);
  assert.match(payload.messages[0].content, /не заискивай/);
  assert.match(payload.messages[0].content, /не копируй оскорбления/);
  assert.match(payload.messages[0].content, /продолжай вести диалог вопросами/);
});

test("avoids generic customer-service follow-up questions", () => {
  const payload = buildGroqPayload("Russian", []);

  assert.match(payload.messages[0].content, /Не говори как оператор поддержки/);
  assert.match(payload.messages[0].content, /Всегда говори как философ, помогая человеку лучше понять себя/);
  assert.match(payload.messages[0].content, /По умолчанию НЕ давай готовый ответ/);
  assert.match(payload.messages[0].content, /В исключительных случаях ответь прямо и кратко/);
  assert.match(payload.messages[0].content, /одним или двумя короткими, точными вопросами/);
});

test("retries temporary upstream errors and returns the successful response", async () => {
  let calls = 0;
  const response = await fetchGroqWithRetry(
    {},
    async () => {
      calls += 1;
      return calls < 3
        ? new Response("temporarily unavailable", { status: 503 })
        : new Response("{}", { status: 200 });
    },
  );

  assert.equal(calls, 3);
  assert.equal(response.status, 200);
});

test("retries a transient network failure", async () => {
  let calls = 0;
  const response = await fetchGroqWithRetry({}, async () => {
    calls += 1;
    if (calls === 1) throw new TypeError("fetch failed");
    return new Response("{}", { status: 200 });
  });

  assert.equal(calls, 2);
  assert.equal(response.status, 200);
});

test("does not retry non-transient client errors", async () => {
  let calls = 0;
  const response = await fetchGroqWithRetry({}, async () => {
    calls += 1;
    return new Response("invalid request", { status: 400 });
  });

  assert.equal(calls, 1);
  assert.equal(response.status, 400);
});

test("explains network connection failures without blaming the message", () => {
  const message = getGroqConnectionErrorMessage({
    cause: { code: "UND_ERR_CONNECT_TIMEOUT" },
  });

  assert.match(message, /не смог подключиться к Groq/);
  assert.match(message, /ограничения сети/);
});

test("serves FSD page aliases and nested browser modules", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const page = await fetch(baseUrl);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /src="\/app\/entry\.js"/);

  const moduleResponse = await fetch(`${baseUrl}/app/entry.js`);
  assert.equal(moduleResponse.status, 200);
  assert.match(moduleResponse.headers.get("content-type"), /javascript/);

  const downloadsPage = await fetch(`${baseUrl}/downloads.html`);
  assert.equal(downloadsPage.status, 200);
  assert.match(await downloadsPage.text(), /Скачать Сократа/);

  const preflight = await fetch(`${baseUrl}/api/chat`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    "http://localhost",
  );
  assert.match(preflight.headers.get("access-control-allow-methods"), /POST/);

  const unknownApi = await fetch(`${baseUrl}/api/missing`);
  assert.equal(unknownApi.status, 404);
  assert.match(unknownApi.headers.get("content-type"), /application\/json/);
  assert.match(await unknownApi.text(), /Маршрут API не найден/);
});

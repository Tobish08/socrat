import {
  createId,
  conversationsKey,
  getTitle,
} from "../../entities/conversation/model/conversation.js";
import {
  LANGS,
  capitalize,
  getSystemLanguageTags,
} from "../../entities/language/model/languages.js";
import { profileKey } from "../../entities/profile/model/storage.js";
import {
  AUTH_KEY,
  AUTH_VERIFIER_KEY,
  USER_KEY,
} from "../../features/authentication/model/storage-keys.js";
import {
  applyTheme,
  setTheme,
  THEME_KEY,
} from "../../features/theme/model/theme.js";
import { $ } from "../../shared/lib/dom.js";
import { readStored } from "../../shared/lib/storage.js";
import { createChatTranscriptWidget } from "../../widgets/chat/transcript.js";
import { createConversationListWidget } from "../../widgets/sidebar/conversation-list.js";

(() => {
  "use strict";

  let publicConfig = {
    groqConfigured: false,
    supabaseConfigured: false,
    supabaseUrl: "",
    supabaseAnonKey: "",
  };
  let user = null;
  let authSession = null;
  let profile = null;
  let conversations = [];
  let temporaryConversation = null;
  let currentConversationId = null;
  let pickedLang = null;
  let pickedLangFromDevice = false;
  let installPrompt = null;
  let toastTimer = 0;
  let cloudNoticeAt = 0;
  const cloudSaveQueues = new Map();
  const conversationEntranceObserver = createEntranceObserver(
    $("conversation-list"),
  );
  const chatEntranceObserver = createEntranceObserver($("chat-scroll"));

  function createEntranceObserver(root) {
    if (typeof IntersectionObserver === "undefined") return null;
    return new IntersectionObserver(
      (entries, observer) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      },
      { root, threshold: 0.08, rootMargin: "0px 0px -16px 0px" },
    );
  }

  function revealOnEnter(element, observer, delay = 0) {
    element.classList.add("reveal-on-scroll");
    if (delay) element.style.setProperty("--reveal-delay", `${delay}ms`);
    if (observer) observer.observe(element);
    else element.classList.add("is-visible");
  }

  function notify(message) {
    const element = $("toast");
    element.textContent = message;
    element.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(
      () => element.classList.remove("visible"),
      3200,
    );
  }

  function show(name) {
    const topbar = document.querySelector(".topbar");
    topbar?.classList.remove("topbar-enter");
    for (const screenName of ["login", "setup", "chat"]) {
      const screen = $(`screen-${screenName}`);
      const active = screenName === name;
      screen.hidden = !active;
      screen.classList.remove("screen-enter");
      if (active) {
        requestAnimationFrame(() => {
          screen.classList.add("screen-enter");
          if (name === "chat") topbar?.classList.add("topbar-enter");
        });
      }
    }
  }

  function showLoginError(message) {
    const element = $("login-error");
    element.textContent = message;
    element.hidden = false;
  }

  function addLoginCredit() {
    const login = $("screen-login");
    if (!login || login.querySelector(".made-by-credit")) return;
    const credit = document.createElement("p");
    credit.className = "made-by-credit";
    credit.textContent = "Made by Tobish";
    const downloads = document.createElement("a");
    downloads.className = "download-app-link";
    downloads.href = "/downloads.html";
    downloads.textContent = "Скачать приложение для своей системы";
    login.append(credit, downloads);
  }

  function cloudError(message) {
    const now = Date.now();
    if (now - cloudNoticeAt < 5000) return;
    cloudNoticeAt = now;
    notify(message);
  }

  async function refreshAuthSession() {
    if (!authSession?.refresh_token || !publicConfig.supabaseConfigured) {
      throw new Error("Сеанс Google завершился. Войдите снова.");
    }
    const response = await fetch(
      `${publicConfig.supabaseUrl}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: {
          apikey: publicConfig.supabaseAnonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh_token: authSession.refresh_token }),
      },
    );
    if (!response.ok)
      throw new Error("Не удалось обновить сеанс Google. Войдите снова.");
    const refreshed = await response.json();
    authSession = {
      ...refreshed,
      expires_at: Date.now() + Number(refreshed.expires_in || 3600) * 1000,
    };
    localStorage.setItem(AUTH_KEY, JSON.stringify(authSession));
    return authSession;
  }

  async function supabaseRequest(path, options = {}, canRefresh = true) {
    if (!publicConfig.supabaseConfigured || !authSession?.access_token) {
      throw new Error("Для облачной синхронизации войдите в Google.");
    }
    const headers = {
      apikey: publicConfig.supabaseAnonKey,
      Authorization: `Bearer ${authSession.access_token}`,
    };
    if (options.body !== undefined)
      headers["Content-Type"] = "application/json";
    if (options.prefer) headers.Prefer = options.prefer;
    const response = await fetch(`${publicConfig.supabaseUrl}${path}`, {
      method: options.method || "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (response.status === 401 && canRefresh) {
      await refreshAuthSession();
      return supabaseRequest(path, options, false);
    }
    if (!response.ok) {
      throw new Error(`Supabase вернул ошибку HTTP ${response.status}.`);
    }
    if (response.status === 204) return null;
    return response.json();
  }

  async function saveProfileCloud() {
    if (!authSession || !profile) return;
    try {
      await supabaseRequest("/rest/v1/socrates_profiles?on_conflict=id", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: {
          id: user.sub,
          nick: profile.nick,
          language_code: profile.lang.code,
          language_name: profile.lang.name,
          language_ru: profile.lang.ru,
          updated_at: new Date().toISOString(),
        },
      });
    } catch (error) {
      cloudError(`Не удалось сохранить профиль в облаке: ${error.message}`);
    }
  }

  async function saveConversationCloud(conversation) {
    if (!authSession || !conversation || !user) return;
    const snapshot = {
      id: conversation.id,
      user_id: user.sub,
      title: getTitle(conversation),
      messages: conversation.messages,
      created_at: conversation.createdAt,
      updated_at: conversation.updatedAt,
    };
    const previous = cloudSaveQueues.get(conversation.id) || Promise.resolve();
    const queued = previous
      .catch(() => {})
      .then(() =>
        supabaseRequest(
          "/rest/v1/socrates_conversations?on_conflict=id",
          {
            method: "POST",
            prefer: "resolution=merge-duplicates,return=minimal",
            body: snapshot,
          },
        ),
      );
    cloudSaveQueues.set(conversation.id, queued);
    try {
      await queued;
    } catch (error) {
      cloudError(`Не удалось синхронизировать беседу: ${error.message}`);
    } finally {
      if (cloudSaveQueues.get(conversation.id) === queued)
        cloudSaveQueues.delete(conversation.id);
    }
  }

  async function loadCloudConversations() {
    try {
      const rows = await supabaseRequest(
        "/rest/v1/socrates_conversations?select=id,user_id,title,messages,created_at,updated_at&order=updated_at.desc&limit=100",
      );
      const local = new Map(
        conversations.map((conversation) => [conversation.id, conversation]),
      );
      const merged = new Map();
      for (const row of Array.isArray(rows) ? rows : []) {
        const cloudConversation = {
          id: row.id,
          user_id: row.user_id,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          messages: Array.isArray(row.messages) ? row.messages : [],
        };
        const localVersion = local.get(row.id);
        const localTime = Date.parse(localVersion?.updatedAt || 0);
        const cloudTime = Date.parse(cloudConversation.updatedAt || 0);
        merged.set(
          row.id,
          localTime > cloudTime ? localVersion : cloudConversation,
        );
      }
      for (const conversation of conversations) {
        if (!merged.has(conversation.id))
          merged.set(conversation.id, conversation);
      }
      conversations = [...merged.values()]
        .sort(
          (a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0),
        )
        .slice(0, 100);
      if (
        !temporaryConversation ||
        currentConversationId !== temporaryConversation.id
      ) {
        if (!currentConversationId || !merged.has(currentConversationId)) {
          currentConversationId = conversations[0]?.id || null;
        }
      }
      localStorage.setItem(
        conversationsKey(user.sub),
        JSON.stringify(conversations),
      );
      renderConversationList();
      renderChat();
      for (const conversation of conversations) {
        if (
          !rows.some((row) => row.id === conversation.id) ||
          Date.parse(conversation.updatedAt || 0) >
            Date.parse(
              rows.find((row) => row.id === conversation.id)?.updated_at || 0,
            )
        ) {
          void saveConversationCloud(conversation);
        }
      }
    } catch (error) {
      cloudError(`Не удалось загрузить беседы из облака: ${error.message}`);
    }
  }

  async function loadCloudProfile() {
    if (!authSession) return;
    try {
      const rows = await supabaseRequest(
        "/rest/v1/socrates_profiles?select=id,nick,language_code,language_name,language_ru&limit=1",
      );
      const row = Array.isArray(rows) ? rows[0] : null;
      if (row) {
        const language = LANGS.find((item) => item.code === row.language_code);
        profile = {
          nick: row.nick,
          lang: {
            code: row.language_code,
            name: row.language_name,
            ru: row.language_ru || language?.ru || row.language_name,
          },
        };
        localStorage.setItem(profileKey(user.sub), JSON.stringify(profile));
      } else if (profile?.nick && profile?.lang) {
        await saveProfileCloud();
      }
    } catch (error) {
      cloudError(`Не удалось загрузить профиль из облака: ${error.message}`);
    }
  }

  function persistProfileLocally() {
    if (!user || !profile) return;
    try {
      localStorage.setItem(profileKey(user.sub), JSON.stringify(profile));
    } catch (_) {
      notify("Не удалось сохранить профиль на устройстве.");
    }
  }

  function persistConversations() {
    if (!user) return;
    try {
      localStorage.setItem(
        conversationsKey(user.sub),
        JSON.stringify(conversations),
      );
    } catch (_) {
      notify(
        "Не удалось сохранить беседу. Освободите место в памяти устройства.",
      );
    }
    const conversation = activeConversation();
    if (authSession && conversation && !conversation.isTemporary)
      void saveConversationCloud(conversation);
  }

  function activeConversation() {
    if (temporaryConversation?.id === currentConversationId)
      return temporaryConversation;
    return (
      conversations.find(
        (conversation) => conversation.id === currentConversationId,
      ) || null
    );
  }

  function createConversation(isTemporary = false) {
    const conversation = {
      id: createId(),
      user_id: user?.sub || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
      isTemporary,
    };
    if (isTemporary) temporaryConversation = conversation;
    else conversations.unshift(conversation);
    currentConversationId = conversation.id;
    if (!isTemporary) persistConversations();
    renderConversationList();
    renderChat();
    closeDrawer();
    $("input").focus();
    return conversation;
  }

  function loadConversations() {
    const stored = readStored(conversationsKey(user.sub), []);
    conversations = Array.isArray(stored)
      ? stored
          .filter(
            (conversation) =>
              conversation &&
              typeof conversation.id === "string" &&
              Array.isArray(conversation.messages),
          )
          .slice(0, 100)
      : [];
    currentConversationId = conversations[0]?.id || null;
    renderConversationList();
    renderChat();
    if (authSession) void loadCloudConversations();
  }

  async function deleteConversation(conversation) {
    if (!window.confirm("Удалить эту беседу? Это действие нельзя отменить."))
      return;

    if (authSession && publicConfig.supabaseConfigured) {
      try {
        await cloudSaveQueues.get(conversation.id);
        const query = new URLSearchParams({
          id: `eq.${conversation.id}`,
          user_id: `eq.${user.sub}`,
        });
        await supabaseRequest(
          `/rest/v1/socrates_conversations?${query.toString()}`,
          { method: "DELETE", prefer: "return=minimal" },
        );
      } catch (error) {
        cloudError(`Не удалось удалить беседу из облака: ${error.message}`);
        return;
      }
    }

    const wasActive = currentConversationId === conversation.id;
    conversations = conversations.filter(
      (item) => item.id !== conversation.id,
    );
    if (wasActive) currentConversationId = conversations[0]?.id || null;
    persistConversations();
    renderConversationList();
    renderChat();
    notify("Беседа удалена.");
  }

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      $("chat-scroll").scrollTop = $("chat-scroll").scrollHeight;
    });
  }

  const { renderConversationList } = createConversationListWidget({
    $,
    getState: () => ({
      conversations,
      temporaryConversation,
      currentConversationId,
    }),
    getTitle,
    observer: conversationEntranceObserver,
    revealOnEnter,
    onSelect(conversation) {
      currentConversationId = conversation.id;
      renderConversationList();
      renderChat();
      closeDrawer();
    },
    onDelete: (conversation) => void deleteConversation(conversation),
  });
  const { makeMessage, renderChat } = createChatTranscriptWidget({
    $,
    getProfile: () => profile,
    getActiveConversation: activeConversation,
    observer: chatEntranceObserver,
    revealOnEnter,
    scrollToBottom: scrollChatToBottom,
    capitalize,
  });

  function setProfileLabels() {
    $("profile-name").textContent = profile?.nick || user?.name || "Путник";
    $("user-avatar").textContent = capitalize(
      (profile?.nick || user?.name || "П").slice(0, 1),
    );
    $("profile-language").textContent = profile?.lang?.ru || "Язык не выбран";
    $("language-label").textContent = profile?.lang?.ru || "Язык";
  }

  function loadProfile() {
    return readStored(profileKey(user.sub));
  }

  function defaultLang() {
    for (const code of getSystemLanguageTags()) {
      const language = LANGS.find((item) => item.code === code);
      if (language) return language;
    }
    return LANGS.find((lang) => lang.code === "ru") || LANGS[0] || null;
  }

  function addSystemLanguageButton() {
    if ($("lang-device")) return;
    const button = document.createElement("button");
    button.id = "lang-device";
    button.className = "system-language-button";
    button.type = "button";
    button.addEventListener("click", () => {
      const language = defaultLang();
      if (language) pickLang(language, true);
    });
    $("lang-list").before(button);
    updateSystemLanguageButton();
  }

  function updateSystemLanguageButton() {
    const button = $("lang-device");
    if (!button) return;
    const language = defaultLang();
    button.textContent = language
      ? `Использовать язык устройства · ${language.native}`
      : "Использовать язык устройства";
  }

  function renderLangList(query = "") {
    const normalized = query.trim().toLowerCase();
    const list = $("lang-list");
    list.replaceChildren();
    const found = LANGS.filter(
      (lang) =>
        !normalized ||
        [lang.ru, lang.en, lang.native, lang.code].some((value) =>
          value.toLowerCase().includes(normalized),
        ),
    );
    if (!found.length) {
      const empty = document.createElement("div");
      empty.className = "lang-none";
      empty.textContent = "Язык не найден. Попробуй другое написание.";
      list.appendChild(empty);
      return;
    }
    for (const lang of found) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `lang-item${pickedLang?.code === lang.code ? " sel" : ""}`;
      button.setAttribute("role", "option");
      button.setAttribute(
        "aria-selected",
        String(pickedLang?.code === lang.code),
      );
      const name = document.createElement("span");
      name.textContent = lang.ru;
      const native = document.createElement("small");
      native.textContent = lang.native;
      button.append(name, native);
      button.addEventListener("click", () => pickLang(lang));
      list.appendChild(button);
    }
  }

  function pickLang(lang, fromDevice = false) {
    pickedLang = { code: lang.code, name: lang.en, ru: lang.ru };
    pickedLangFromDevice = fromDevice;
    $("lang-picked").textContent = `Выбран язык: ${lang.ru}${fromDevice ? " · язык устройства" : ` (${lang.native})`}`;
    renderLangList($("lang-search").value);
    validateSetup();
  }

  function validateSetup() {
    $("setup-go").disabled = $("nick").value.trim().length < 2 || !pickedLang;
  }

  function openSetup() {
    addSystemLanguageButton();
    $("nick").value = profile?.nick || user?.name || "";
    pickedLang = profile?.lang ? { ...profile.lang } : null;
    if (!pickedLang) {
      const language = defaultLang();
      if (language)
        pickedLang = {
          code: language.code,
          name: language.en,
          ru: language.ru,
        };
    }
    pickedLangFromDevice = !profile?.lang && Boolean(pickedLang);
    $("lang-search").value = "";
    $("lang-picked").textContent = pickedLang
      ? `Выбран язык: ${pickedLang.ru}${pickedLangFromDevice ? " · язык устройства" : ""}`
      : "";
    renderLangList();
    validateSetup();
    show("setup");
  }

  function enterChat() {
    setProfileLabels();
    loadConversations();
    show("chat");
    $("input").focus();
  }

  function route() {
    if (!user) {
      show("login");
      renderSettingsStatus();
      return;
    }
    profile = profile || loadProfile();
    if (profile?.nick && profile?.lang) enterChat();
    else openSetup();
    renderSettingsStatus();
  }

  async function loadConfig() {
    try {
      const response = await fetch(window.socratesApiUrl("/api/config"), {
        cache: "no-store",
      });
      if (response.ok) publicConfig = await response.json();
    } catch (_) {}
    renderSettingsStatus();
  }

  function toBase64Url(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  async function startGoogleLogin() {
    if (!publicConfig.supabaseConfigured) {
      const message =
        "Сначала укажите SUPABASE_URL и SUPABASE_ANON_KEY в файле .env.";
      if ($("screen-login").hidden) notify(message);
      else showLoginError(message);
      return;
    }
    try {
      const verifier = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
      const challenge = toBase64Url(new Uint8Array(digest));
      localStorage.setItem(AUTH_VERIFIER_KEY, verifier);
      const authorize = new URL("/auth/v1/authorize", publicConfig.supabaseUrl);
      authorize.searchParams.set("provider", "google");
      authorize.searchParams.set(
      "redirect_to",
      `${location.origin}${location.pathname}`,
    );
      authorize.searchParams.set("code_challenge", challenge);
      authorize.searchParams.set("code_challenge_method", "s256");
      authorize.searchParams.set("prompt", "select_account");
      location.assign(authorize.toString());
    } catch (_) {
      notify("Не удалось начать защищённый вход. Обновите страницу и попробуйте снова.");
    }
  }

  async function acceptAuthRedirect() {
    const query = new URLSearchParams(location.search);
    const fragment = new URLSearchParams(location.hash.slice(1));
    const authError = query.get("error_description") || query.get("error") ||
      fragment.get("error_description") || fragment.get("error");
    if (authError) {
      history.replaceState(null, "", location.pathname);
      showLoginError(
        "Google-вход не завершён. Проверьте настройки OAuth в Supabase.",
      );
      return false;
    }
    const code = query.get("code");
    if (code) {
      const verifier = localStorage.getItem(AUTH_VERIFIER_KEY);
      history.replaceState(null, "", location.pathname);
      if (!verifier || !publicConfig.supabaseConfigured) {
        localStorage.removeItem(AUTH_VERIFIER_KEY);
        showLoginError("Не удалось подтвердить Google-вход. Начните вход ещё раз.");
        return false;
      }
      try {
        const response = await fetch(
          `${publicConfig.supabaseUrl}/auth/v1/token?grant_type=pkce`,
          {
            method: "POST",
            headers: {
              apikey: publicConfig.supabaseAnonKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
          }
        );
        if (!response.ok) throw new Error("Supabase отклонил код входа.");
        const tokens = await response.json();
        authSession = {
          ...tokens,
          expires_at: Date.now() + Number(tokens.expires_in || 3600) * 1000,
        };
        localStorage.setItem(AUTH_KEY, JSON.stringify(authSession));
        localStorage.removeItem(AUTH_VERIFIER_KEY);
        return true;
      } catch (_) {
        localStorage.removeItem(AUTH_VERIFIER_KEY);
        showLoginError("Не удалось подтвердить Google-вход. Проверьте настройки Supabase и попробуйте снова.");
        return false;
      }
    }
    const accessToken = fragment.get("access_token");
    const refreshToken = fragment.get("refresh_token");
    if (!accessToken || !refreshToken) return false;
    authSession = {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_at:
        Number(fragment.get("expires_at") || 0) * 1000 ||
        Date.now() + Number(fragment.get("expires_in") || 3600) * 1000,
    };
    localStorage.setItem(AUTH_KEY, JSON.stringify(authSession));
    history.replaceState(null, "", location.pathname);
    return true;
  }

  async function restoreGoogleSession() {
    authSession = readStored(AUTH_KEY);
    if (!authSession?.refresh_token) return false;
    const cachedUser = readStored(USER_KEY);
    const cachedProfile = cachedUser
      ? readStored(profileKey(cachedUser.sub))
      : null;
    try {
      if (
        !authSession.expires_at ||
        authSession.expires_at < Date.now() + 60_000
      ) {
        await refreshAuthSession();
      }
      const data = await supabaseRequest("/auth/v1/user");
      user = {
        sub: data.id,
        name:
          data.user_metadata?.full_name ||
          data.user_metadata?.name ||
          data.email ||
          "Путник",
        email: data.email || "",
        picture: data.user_metadata?.avatar_url || "",
      };
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      profile = loadProfile();
      await loadCloudProfile();
      return true;
    } catch (error) {
      authSession = null;
      user = cachedUser;
      profile = cachedProfile;
      if (error instanceof TypeError) {
        cloudError(
          "Нет связи с Supabase. Пока доступны сохранённые на устройстве данные.",
        );
      } else {
        localStorage.removeItem(AUTH_KEY);
        if (!user) showLoginError(`${error.message} Повторите вход с Google.`);
        else cloudError(`${error.message} Данные на устройстве сохранены.`);
      }
      return Boolean(user);
    }
  }

  function renderSettingsStatus() {
    const signedIn = Boolean(authSession && user && user.sub !== "guest");
    $("settings-auth-status").textContent = signedIn
      ? `Вход выполнен${user.email ? `: ${user.email}` : " через Google"}.`
      : user?.sub === "guest"
        ? "Сейчас используется гостевой профиль на этом устройстве."
        : "Вход через Google не выполнен.";
    $("settings-google-login").textContent = signedIn
      ? "Сменить аккаунт Google"
      : "Войти с Google";
    $("settings-google-login").disabled = !publicConfig.supabaseConfigured;
    $("settings-cloud-status").textContent = !publicConfig.supabaseConfigured
      ? "Supabase не настроен. Заполни SUPABASE_URL и SUPABASE_ANON_KEY в .env."
      : signedIn
        ? "Supabase подключён. Профиль и беседы синхронизируются."
        : "Supabase настроен. Войди через Google, чтобы включить синхронизацию.";
  }

  function openSettings() {
    renderSettingsStatus();
    $("settings-modal").hidden = false;
    closeDrawer();
    $("close-settings").focus();
  }

  function closeSettings() {
    $("settings-modal").hidden = true;
    $("open-settings").focus();
  }

  function openDrawer() {
    $("sidebar").classList.add("open");
    $("drawer-backdrop").hidden = false;
    $("menu-toggle").setAttribute("aria-expanded", "true");
  }

  function closeDrawer() {
    $("sidebar").classList.remove("open");
    $("drawer-backdrop").hidden = true;
    $("menu-toggle").setAttribute("aria-expanded", "false");
  }

  async function installApp() {
    if (!installPrompt) {
      notify(
        "В браузере выбери «Установить приложение» или «Добавить на главный экран».",
      );
      return;
    }
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $("install-app").hidden = true;
  }

  $("guest-login").addEventListener("click", () => {
    authSession = null;
    user = { sub: "guest", name: "Путник", email: "", picture: "" };
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    profile = null;
    route();
  });
  $("google-login").addEventListener("click", startGoogleLogin);
  $("nick").addEventListener("input", validateSetup);
  $("lang-search").addEventListener("input", (event) =>
    renderLangList(event.target.value),
  );
  $("setup-go").addEventListener("click", () => {
    if (!pickedLang || !user) return;
    profile = {
      nick: $("nick").value.trim(),
      lang: { code: pickedLang.code, name: pickedLang.name, ru: pickedLang.ru },
    };
    persistProfileLocally();
    void saveProfileCloud();
    enterChat();
  });
  $("btn-lang").addEventListener("click", () => {
    openSetup();
    closeDrawer();
  });
  $("new-chat").addEventListener("click", createConversation);
  $("temporary-chat").addEventListener("click", () => {
    if (temporaryConversation) {
      if (temporaryConversation.id === currentConversationId) {
        if (!temporaryConversation.messages.length) return;
        if (
          !window.confirm(
            "Начать новый временный чат? Текущий временный чат будет удалён.",
          )
        )
          return;
        temporaryConversation = null;
      }
      if (!temporaryConversation) createConversation(true);
      else {
        currentConversationId = temporaryConversation.id;
        renderConversationList();
        renderChat();
        closeDrawer();
        $("input").focus();
      }
      return;
    }
    createConversation(true);
  });
  $("open-settings").addEventListener("click", openSettings);
  $("close-settings").addEventListener("click", closeSettings);
  $("settings-backdrop").addEventListener("click", closeSettings);
  $("settings-google-login").addEventListener("click", startGoogleLogin);
  for (const button of document.querySelectorAll("[data-theme-choice]")) {
    button.addEventListener("click", () =>
      setTheme(button.dataset.themeChoice),
    );
  }
  window
    .matchMedia?.("(prefers-color-scheme: dark)")
    .addEventListener?.("change", () => {
      if (localStorage.getItem(THEME_KEY) === "system") applyTheme("system");
    });
  $("menu-toggle").addEventListener("click", () => {
    if ($("sidebar").classList.contains("open")) closeDrawer();
    else openDrawer();
  });
  $("drawer-backdrop").addEventListener("click", closeDrawer);
  $("install-app").addEventListener("click", installApp);
  $("btn-logout").addEventListener("click", () => {
    if (authSession && publicConfig.supabaseConfigured) {
      void supabaseRequest("/auth/v1/logout", { method: "POST" }).catch(
        () => {},
      );
    }
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(AUTH_KEY);
    authSession = null;
    user = null;
    profile = null;
    conversations = [];
    temporaryConversation = null;
    currentConversationId = null;
    renderSettingsStatus();
    closeDrawer();
    closeSettings();
    show("login");
  });

  const input = $("input");
  const send = $("send");
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("form").requestSubmit();
    }
  });

  $("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || send.disabled || !profile) return;

    const conversation = activeConversation() || createConversation();
    const requestMessages = conversation.messages
      .filter(
        (message) => message.role === "user" || message.role === "assistant",
      )
      .slice(-10)
      .map(({ role, content }) => ({ role, content }));
    const sentMessage = {
      role: "user",
      content: text,
      at: new Date().toISOString(),
    };
    conversation.messages.push(sentMessage);
    conversation.updatedAt = new Date().toISOString();
    persistConversations();
    renderConversationList();
    $("chat").querySelector(".welcome")?.remove();
    const userRow = makeMessage({ role: "user", content: text });

    input.value = "";
    input.style.height = "auto";
    send.disabled = true;
    const typing = makeMessage({ role: "assistant", content: "" }, true);
    try {
      const response = await fetch(window.socratesApiUrl("/api/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: profile.lang.name,
          messages: [...requestMessages, { role: "user", content: text }],
        }),
      });
      if (
        !response.headers
          .get("content-type")
          ?.toLowerCase()
          .includes("application/json")
      ) {
        throw new Error(
          "Сервер приложения вернул страницу вместо данных API. Проверьте адрес сервера и подключение к интернету.",
        );
      }
      const data = await response.json();
      if (!response.ok) {
        const requestError = new Error(
          data.error || "Сократ временно молчит.",
        );
        requestError.retryable =
          response.status === 408 ||
          response.status === 429 ||
          response.status >= 500;
        throw requestError;
      }
      conversation.messages.push({
        role: "assistant",
        content: data.answer,
        at: new Date().toISOString(),
      });
      conversation.updatedAt = new Date().toISOString();
      persistConversations();
      typing.remove();
      if (currentConversationId === conversation.id)
        makeMessage({ role: "assistant", content: data.answer });
      renderConversationList();
    } catch (error) {
      typing.classList.remove("typing");
      typing.classList.add("error");
      const bubble = typing.querySelector(".message-bubble");
      const retryable = Boolean(error?.retryable) || error instanceof TypeError;
      bubble.textContent = retryable
        ? `С сообщением всё в порядке — связь с Сократом временно прервалась. ${error?.message || "Попробуйте ещё раз."}`
        : error?.message || "Не удалось получить ответ.";
      const failedReply = {
        role: "error",
        content: error?.message || "Не удалось получить ответ.",
      };
      conversation.messages.push(failedReply);
      if (retryable) {
        const retryButton = document.createElement("button");
        retryButton.type = "button";
        retryButton.className = "message-retry";
        retryButton.textContent = "Повторить";
        retryButton.addEventListener("click", () => {
          typing.remove();
          userRow.remove();
          conversation.messages = conversation.messages.filter(
            (message) => message !== sentMessage && message !== failedReply,
          );
          persistConversations();
          input.value = text;
          input.style.height = "auto";
          input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
          $("form").requestSubmit();
        });
        bubble.append(document.createElement("br"), retryButton);
      }
      conversation.updatedAt = new Date().toISOString();
      persistConversations();
    } finally {
      send.disabled = false;
      if (currentConversationId === conversation.id) {
        input.focus();
        scrollChatToBottom();
      }
    }
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    $("install-app").hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    $("install-app").hidden = true;
    notify("Сократ установлен на устройство.");
  });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js").catch(() => {
        notify(
          "Не удалось включить офлайн-режим. Онлайн-чат продолжит работать.",
        );
      });
    });
  }

  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (!user) return;
      if ($("screen-chat").hidden) route();
      else createConversation();
    }
    if (event.key === "Escape") closeDrawer();
    if (event.key === "Escape" && !$("settings-modal").hidden) closeSettings();
  });

  async function bootstrap() {
    const startedAt = performance.now();
    addLoginCredit();
    applyTheme(localStorage.getItem(THEME_KEY) || "system");
    await loadConfig();
    const callbackSession = await acceptAuthRedirect();
    let restored = false;
    if (
      publicConfig.supabaseConfigured &&
      (callbackSession || readStored(AUTH_KEY))
    ) {
      restored = await restoreGoogleSession();
    }
    if (!restored) {
      authSession = null;
      user = readStored(USER_KEY);
      profile = user ? loadProfile() : null;
    }
    route();
    renderSettingsStatus();
    const minimumDuration = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
      ? 0
      : 5000;
    const remaining = minimumDuration - (performance.now() - startedAt);
    if (remaining > 0)
      await new Promise((resolve) => window.setTimeout(resolve, remaining));
    $("app-loading").classList.add("is-leaving");
  }

  void bootstrap();
})();

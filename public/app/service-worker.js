"use strict";

const CACHE_NAME = "socrates-shell-v13";
const APP_SHELL = [
  "/",
  "/index.html",
  "/pages/chat/index.html",
  "/pages/chat/ui/styles.css",
  "/app/entry.js",
  "/pages/chat/index.js",
  "/app/manifest.webmanifest",
  "/shared/api/config.js",
  "/shared/lib/dom.js",
  "/shared/lib/storage.js",
  "/entities/language/model/languages.js",
  "/entities/conversation/model/conversation.js",
  "/entities/profile/model/storage.js",
  "/features/authentication/model/storage-keys.js",
  "/features/theme/model/theme.js",
  "/widgets/chat/transcript.js",
  "/widgets/sidebar/conversation-list.js",
  "/shared/assets/icons/icon.svg",
  "/shared/assets/icons/icon-192.png",
  "/shared/assets/icons/icon-512.png",
  "/downloads.html",
  "/pages/downloads/index.html",
  "/pages/downloads/ui/styles.css",
  "/pages/downloads/index.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names
        .filter((name) => name.startsWith("socrates-shell-") && name !== CACHE_NAME)
        .map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () =>
        (await caches.match("/index.html")) || Response.error()
      )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fresh = fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
      return cached || fresh;
    })
  );
});

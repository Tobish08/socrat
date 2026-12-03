"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const publicDir = path.join(root, "public");
const webDir = path.join(root, "www");

fs.mkdirSync(webDir, { recursive: true });
fs.cpSync(publicDir, webDir, { recursive: true });
fs.copyFileSync(
  path.join(publicDir, "pages", "chat", "index.html"),
  path.join(webDir, "index.html"),
);
fs.copyFileSync(
  path.join(publicDir, "pages", "downloads", "index.html"),
  path.join(webDir, "downloads.html"),
);
fs.copyFileSync(
  path.join(publicDir, "app", "service-worker.js"),
  path.join(webDir, "service-worker.js"),
);
console.log("Copied public assets to www for Capacitor.");

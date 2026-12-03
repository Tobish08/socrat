"use strict";

const fs = require("node:fs");
const path = require("node:path");

const appUrlValue = process.env.SOCRATES_APP_URL;
if (!appUrlValue) {
  throw new Error(
    "Set SOCRATES_APP_URL to the deployed HTTPS address before building desktop installers.",
  );
}

let appUrl;
try {
  appUrl = new URL(appUrlValue);
} catch {
  throw new Error("SOCRATES_APP_URL must be a valid HTTPS URL.");
}
if (
  appUrl.protocol !== "https:" ||
  appUrl.hostname === "localhost" ||
  appUrl.hostname === "127.0.0.1"
) {
  throw new Error("SOCRATES_APP_URL must be a public HTTPS address.");
}

const configPath = path.join(__dirname, "..", "desktop", "app-url.json");
fs.writeFileSync(
  configPath,
  `${JSON.stringify({ url: appUrl.origin }, null, 2)}\n`,
  { mode: 0o600 },
);
console.log("Prepared desktop wrapper for the configured HTTPS app URL.");

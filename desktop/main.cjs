"use strict";

const path = require("node:path");
const { app, BrowserWindow, dialog } = require("electron");

function readAppUrl() {
  const configPath = path.join(__dirname, "app-url.json");
  let config;
  try {
    config = require(configPath);
  } catch (error) {
    throw new Error(
      `Desktop app URL is missing. Build with SOCRATES_APP_URL set. (${error.message})`,
    );
  }
  const appUrl = new URL(config.url);
  if (appUrl.protocol !== "https:" || appUrl.hostname === "localhost") {
    throw new Error("Desktop builds must use the public HTTPS application URL.");
  }
  return appUrl;
}

function isTrustedUrl(target, appOrigin) {
  try {
    const url = new URL(target);
    return (
      url.protocol === "https:" &&
      (url.origin === appOrigin ||
        url.hostname === "accounts.google.com" ||
        url.hostname === "accounts.youtube.com" ||
        url.hostname.endsWith(".supabase.co"))
    );
  } catch {
    return false;
  }
}

async function createWindow() {
  const appUrl = readAppUrl();
  const window = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 360,
    minHeight: 560,
    backgroundColor: "#17211e",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.on("will-navigate", (event, target) => {
    if (!isTrustedUrl(target, appUrl.origin)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url }) => ({
    action: isTrustedUrl(url, appUrl.origin) ? "allow" : "deny",
  }));

  try {
    await window.loadURL(appUrl.href);
  } catch (error) {
    dialog.showErrorBox(
      "Не удалось открыть Цифрового Сократа",
      `Проверьте интернет и адрес сайта приложения. ${error.message}`,
    );
    app.quit();
  }
}

app.whenReady().then(createWindow).catch((error) => {
  console.error("Could not start desktop app:", error);
  dialog.showErrorBox("Ошибка запуска", error.message);
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});

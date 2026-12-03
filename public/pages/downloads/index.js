"use strict";

const platforms = [
  { id: "android", title: "Android", detail: "Установочный файл APK" },
  { id: "windows", title: "Windows", detail: "Установщик EXE" },
  { id: "linux", title: "Linux", detail: "Пакет DEB для Debian и Ubuntu" },
];

function renderReleases(releases) {
  const list = document.getElementById("release-list");
  list.replaceChildren();

  for (const platform of platforms) {
    const release = releases[platform.id];
    const card = document.createElement("article");
    card.className = "release-card";

    const title = document.createElement("h2");
    title.textContent = platform.title;
    const detail = document.createElement("p");
    detail.textContent = platform.detail;
    const link = document.createElement("a");
    link.className = "release-download";
    link.textContent = release?.available ? "Скачать" : "Пока недоступно";

    if (release?.available) {
      link.href = `/download/${platform.id}`;
      link.setAttribute("download", "");
    } else {
      link.href = "#";
      link.setAttribute("aria-disabled", "true");
      link.tabIndex = -1;
    }

    card.append(title, detail, link);
    list.appendChild(card);
  }
}

async function loadReleases() {
  const status = document.getElementById("release-status");
  try {
    const response = await fetch(window.socratesApiUrl("/api/releases"), {
      cache: "no-store",
    });
    if (!response.ok)
      throw new Error(`Сервер вернул HTTP ${response.status}.`);
    const data = await response.json();
    renderReleases(data.releases || {});
    status.textContent = Object.values(data.releases || {}).some(
      (release) => release.available,
    )
      ? "Доступные сборки можно скачать по ссылкам выше."
      : "Для публикации установщиков сначала нужны публичный HTTPS-адрес приложения и подписанные сборки.";
  } catch (error) {
    status.textContent = `Не удалось загрузить список сборок: ${error.message}`;
  }
}

void loadReleases();

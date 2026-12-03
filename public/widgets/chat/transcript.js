export function createChatTranscriptWidget({
  $,
  getProfile,
  getActiveConversation,
  observer,
  revealOnEnter,
  scrollToBottom,
  capitalize,
}) {
  const suggestions = [
    "Что делает жизнь по-настоящему осмысленной?",
    "Можно ли быть свободным от чужого мнения?",
    "Почему нам так трудно менять привычки?",
    "Что важнее: быть правым или быть понятым?",
  ];

  function makeWelcome() {
    const welcome = document.createElement("div");
    welcome.className = "welcome";
    const icon = document.createElement("div");
    icon.className = "welcome-icon";
    icon.textContent = "✳";
    icon.setAttribute("aria-hidden", "true");
    const eyebrow = document.createElement("p");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = "РАЗГОВОР НАЧИНАЕТСЯ С ВОПРОСА";
    const heading = document.createElement("h1");
    heading.append(
      "Привет, ",
      document.createTextNode(getProfile()?.nick || "путник"),
      document.createElement("br"),
    );
    const colored = document.createElement("span");
    colored.textContent = "о чём подумаем?";
    heading.append(colored);
    const copy = document.createElement("p");
    copy.className = "welcome-copy";
    copy.textContent =
      " Самый лучший цифровой ИИ филосов чтобы найти себя.";
    const temporaryNote = document.createElement("p");
    temporaryNote.className = "temporary-note";
    temporaryNote.hidden = !getActiveConversation()?.isTemporary;
    temporaryNote.textContent =
      "Временный чат не сохраняется и исчезнет после перезагрузки страницы.";
    const grid = document.createElement("div");
    grid.className = "suggestion-grid";
    for (const suggestion of suggestions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "suggestion";
      const text = document.createElement("span");
      text.textContent = suggestion;
      const arrow = document.createElement("span");
      arrow.textContent = "↗";
      arrow.setAttribute("aria-hidden", "true");
      button.append(text, arrow);
      button.addEventListener("click", () => {
        $("input").value = suggestion;
        $("form").requestSubmit();
      });
      grid.appendChild(button);
      revealOnEnter(button, observer, grid.children.length * 55);
    }
    welcome.append(icon, eyebrow, heading, copy, temporaryNote, grid);
    return welcome;
  }

  function makeMessage(message, typing = false) {
    const row = document.createElement("article");
    const role = message.role === "user" ? "user" : "assistant";
    row.className = `message-row ${role}${message.error ? " error" : ""}${typing ? " typing" : ""}`;
    const profile = getProfile();
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.textContent =
      role === "user" ? capitalize((profile?.nick || "П").slice(0, 1)) : "Σ";
    avatar.setAttribute("aria-hidden", "true");
    const body = document.createElement("div");
    body.className = "message-body";
    const label = document.createElement("span");
    label.className = "message-label";
    label.textContent = role === "user" ? profile?.nick || "Ты" : "Сократ";
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    if (typing) {
      bubble.setAttribute("aria-label", "Сократ печатает");
      const dots = document.createElement("span");
      dots.className = "dots";
      for (let index = 0; index < 3; index++)
        dots.appendChild(document.createElement("span"));
      bubble.appendChild(dots);
    } else {
      bubble.textContent = message.content;
    }
    body.append(label, bubble);
    row.append(avatar, body);
    $("chat").appendChild(row);
    revealOnEnter(row, observer);
    scrollToBottom();
    return row;
  }

  function renderChat() {
    const chat = $("chat");
    observer?.disconnect();
    chat.replaceChildren();
    const conversation = getActiveConversation();
    if (!conversation || conversation.messages.length === 0) {
      chat.appendChild(makeWelcome());
      return;
    }
    for (const message of conversation.messages) {
      if (message.role === "user" || message.role === "assistant")
        makeMessage(message);
      else if (message.role === "error")
        makeMessage({ ...message, role: "assistant", error: true });
    }
    scrollToBottom();
  }

  return { makeMessage, renderChat };
}

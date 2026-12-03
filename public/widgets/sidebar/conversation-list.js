export function createConversationListWidget({
  $,
  getState,
  getTitle,
  observer,
  revealOnEnter,
  onSelect,
  onDelete,
}) {
  function renderConversationList() {
    const { conversations, temporaryConversation, currentConversationId } =
      getState();
    const list = $("conversation-list");
    observer?.disconnect();
    list.replaceChildren();
    const temporaryButton = $("temporary-chat");
    const temporaryIsActive =
      temporaryConversation?.id === currentConversationId;
    temporaryButton.setAttribute(
      "aria-pressed",
      String(temporaryIsActive),
    );
    $("temporary-chat-label").textContent = temporaryIsActive
      ? "Временный чат активен"
      : temporaryConversation
        ? "Вернуться к временному чату"
        : "Новый временный чат";
    if (!conversations.length) {
      const empty = document.createElement("p");
      empty.className = "conversation-empty";
      empty.textContent = "Здесь появятся твои разговоры с Сократом.";
      list.appendChild(empty);
      return;
    }

    const sorted = [...conversations].sort(
      (a, b) =>
        new Date(b.updatedAt || b.createdAt) -
        new Date(a.updatedAt || a.createdAt),
    );
    for (const [index, conversation] of sorted.entries()) {
      const row = document.createElement("div");
      row.className = "conversation-row";
      const selectButton = document.createElement("button");
      selectButton.type = "button";
      selectButton.className = `conversation-item${conversation.id === currentConversationId ? " active" : ""}`;
      selectButton.setAttribute(
        "aria-current",
        conversation.id === currentConversationId ? "page" : "false",
      );
      const icon = document.createElement("span");
      icon.className = "conversation-icon";
      icon.textContent = "◌";
      icon.setAttribute("aria-hidden", "true");
      const title = document.createElement("span");
      title.className = "conversation-title";
      title.textContent = getTitle(conversation);
      selectButton.append(icon, title);
      selectButton.addEventListener("click", () => onSelect(conversation));
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "conversation-delete";
      deleteButton.textContent = "×";
      deleteButton.setAttribute(
        "aria-label",
        `Удалить беседу: ${getTitle(conversation)}`,
      );
      deleteButton.title = "Удалить беседу";
      deleteButton.addEventListener("click", () => onDelete(conversation));
      row.append(selectButton, deleteButton);
      list.appendChild(row);
      revealOnEnter(row, observer, Math.min(index, 8) * 35);
    }
  }

  return { renderConversationList };
}

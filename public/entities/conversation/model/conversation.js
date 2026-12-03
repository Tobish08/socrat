export const conversationsKey = (id) => `socrates_conversations_${id}`;

export function createId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getTitle(conversation) {
  const firstQuestion = conversation.messages.find(
    (message) => message.role === "user",
  );
  if (!firstQuestion) return "Новая беседа";
  return firstQuestion.content.length > 35
    ? `${firstQuestion.content.slice(0, 34).trim()}…`
    : firstQuestion.content;
}

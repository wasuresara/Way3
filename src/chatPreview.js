export const CHAT_PREVIEW_KEY = "way-chat-preview";

export function readChatPreview(search, storage) {
  const params = new URLSearchParams(
    search ?? (typeof window !== "undefined" ? window.location.search : ""),
  );
  const store =
    storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
  const value = params.get("chat");
  if (!store) return value === "1";
  try {
    if (value === "1") store.setItem(CHAT_PREVIEW_KEY, "1");
    else if (value === "0") store.removeItem(CHAT_PREVIEW_KEY);
    return store.getItem(CHAT_PREVIEW_KEY) === "1";
  } catch {
    return value === "1";
  }
}

// The form posts here. Delivery lives in /api/inquiry: Telegram when
// TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set, otherwise Web3Forms.
export async function submitInquiry(payload) {
  const response = await fetch("/api/inquiry", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    const error = new Error(data.error || "send_failed");
    error.code = data.error || "send_failed";
    throw error;
  }
  return data;
}

import { goUrl, whatsAppDigits } from "./links.js";

export const STATUS_LABEL = {
  booked: "Записан",
  missed: "Не записан / не дозвонились",
  declined: "Отклонён",
};

export function inquiryKeyboard({ origin, secret, inquiryId, record, chatId }) {
  const rows = [
    [{ text: STATUS_LABEL.booked, callback_data: `st:${inquiryId}:booked` }],
    [{ text: STATUS_LABEL.missed, callback_data: `st:${inquiryId}:missed` }],
    [
      {
        text: STATUS_LABEL.declined,
        callback_data: `st:${inquiryId}:declined`,
      },
    ],
    [{ text: "История", callback_data: `hi:${inquiryId}` }],
  ];
  if (record?.anonymised) return { inline_keyboard: rows };
  const contacts = [];
  const digits = whatsAppDigits(record?.phone);
  if (secret && record?.phone) {
    contacts.push({
      text: "Call",
      url: goUrl(origin, secret, inquiryId, "call", chatId),
    });
  }
  if (secret && record?.email) {
    contacts.push({
      text: "Email",
      url: goUrl(origin, secret, inquiryId, "mail", chatId),
    });
  }
  if (digits && secret) {
    contacts.push({
      text: "WhatsApp",
      url: goUrl(origin, secret, inquiryId, "wa", chatId),
    });
  } else if (digits) {
    contacts.push({ text: "WhatsApp", url: `https://wa.me/${digits}` });
  }
  if (contacts.length) rows.push(contacts);
  return { inline_keyboard: rows };
}

import { clientsKeyboard, helpText } from "./botCommands.js";
import {
  clearPrompt,
  clientCard,
  clientList,
  deletionPrompt,
  statsText,
} from "./clientText.js";
import { emailKey, nameKey, phoneKey } from "./clients.js";
import { confirmKeyboard, mayErase } from "./erasure.js";
import { grantDelete, normalizeUsername, revokeDelete } from "./whitelist.js";

const STORE =
  "Die Liste ist noch nicht verbunden. Im Projekt fehlt DATABASE_URL (Neon Postgres).";

const PLUS_REQUIRED =
  "Nur wer ein + hat, kann löschen. Ed vergibt das mit /grant @username.";

function firstToken(arg) {
  return (
    String(arg || "")
      .trim()
      .split(/\s+/)[0] || ""
  );
}

function roleOf({ isAdmin, staff }) {
  if (isAdmin) return "admin";
  if (staff) return "staff";
  return "public";
}

function searchable(arg) {
  const raw = String(arg || "").trim();
  if (!raw) return false;
  if (phoneKey(raw) || emailKey(raw)) return true;
  if (/^[a-f0-9]{8}$/i.test(raw)) return true;
  return nameKey(raw).length >= 2;
}

async function oneClient(repo, arg) {
  const found = await repo.searchClients(arg);
  if (!found.length) return { text: "Kein Kunde dazu." };
  if (found.length > 1) return { text: clientList(found) };
  const profile = await repo.clientProfile(found[0].id);
  if (!profile) return { text: "Kein Kunde dazu." };
  return { profile };
}

export async function handleStaffCommand(ctx) {
  const { command, isAdmin, staff, plus, repo, store, actor, chatId } = ctx;
  const name = command.name;

  if (name === "help") {
    const role = roleOf(ctx);
    const text = helpText({ role });
    if (role === "public") return { text };
    return { text, markup: clientsKeyboard(ctx.adminUrl) };
  }

  if (name === "admin") {
    if (!isAdmin && !staff) return { silent: true };
    return {
      text: "Клиенты theWAY. Кнопка открывает таблицу.",
      markup: clientsKeyboard(ctx.adminUrl),
    };
  }

  if (name === "grant" || name === "revoke") {
    if (!isAdmin) return { silent: true };
    if (!store?.update) return { text: STORE };
    let status = "invalid";
    let who = "";
    const updated = await store.update((data) => {
      const result =
        name === "grant"
          ? grantDelete(data, firstToken(command.arg))
          : revokeDelete(data, firstToken(command.arg));
      status = result.status;
      who = result.name || "";
      return result.data;
    });
    if (updated == null) return { text: STORE, changed: false };
    if (name === "grant") {
      if (status === "granted") {
        return { text: `@${who} darf jetzt löschen (+).`, changed: true };
      }
      if (status === "exists")
        return { text: `@${who} hat das Löschrecht (+) schon.` };
      if (status === "missing") {
        return {
          text: `@${who || "?"} steht nicht auf der Liste. Zuerst /add.`,
        };
      }
      return { text: "Так: /grant @username" };
    }
    if (status === "revoked") {
      return {
        text: `@${who} hat das Löschrecht (+) nicht mehr.`,
        changed: true,
      };
    }
    if (status === "absent") return { text: `@${who} hatte kein Löschrecht.` };
    if (status === "missing")
      return { text: `@${who || "?"} steht nicht auf der Liste.` };
    return { text: "Так: /revoke @username" };
  }

  if (!["client", "stats", "delete", "clear"].includes(name)) return null;
  if (!isAdmin && !staff) return { silent: true };
  if (
    (name === "delete" || name === "clear") &&
    !mayErase({ isAdmin, canDelete: plus })
  ) {
    return { text: PLUS_REQUIRED };
  }
  if (repo?.configured === false) return { text: STORE };
  if (!repo?.configured && !repo?.searchClients && name !== "stats") {
    return { text: STORE };
  }
  if (name !== "stats" && !repo?.searchClients && name !== "clear") {
    return { text: STORE };
  }

  if (name === "stats") {
    if (!repo?.stats) return { text: STORE };
    const result = await repo.stats(command.arg);
    if (!result) return { text: STORE };
    if (result.error === "period") {
      return {
        text: "Zeitraum: heute, woche, monat, jahr, alles, oder zum Beispiel 30d.",
      };
    }
    return { text: statsText(result.period, result.report) };
  }

  if (name === "client") {
    if (!searchable(command.arg)) {
      return { text: "Так: /client <телефон или имя>" };
    }
    const picked = await oneClient(repo, command.arg.trim());
    if (picked.text) return picked;
    return { text: clientCard(picked.profile) };
  }

  if (name === "delete") {
    if (!searchable(command.arg)) {
      return { text: "Так: /delete <телефон или имя>" };
    }
    const picked = await oneClient(repo, command.arg.trim());
    if (picked.text) return picked;
    if (!repo.createPending) return { text: STORE };
    const token = await repo.createPending({
      kind: "delete",
      targetId: picked.profile.client.id,
      actor,
      chatId,
    });
    if (!token) return { text: STORE };
    return {
      text: deletionPrompt(
        picked.profile.client,
        picked.profile.inquiries.length,
      ),
      markup: confirmKeyboard(token, "delete"),
    };
  }

  const inquiryId = firstToken(command.arg).toLowerCase();
  if (!/^[a-f0-9]{8}$/.test(inquiryId)) {
    return { text: "Так: /clear <id>" };
  }
  if (!repo?.getInquiry || !repo.createPending) return { text: STORE };
  const inquiry = await repo.getInquiry(inquiryId);
  if (!inquiry || inquiry.anonymised) {
    return { text: "Diese Anfrage gibt es nicht oder ist schon leer." };
  }
  const token = await repo.createPending({
    kind: "clear",
    targetId: inquiryId,
    actor,
    chatId,
  });
  if (!token) return { text: STORE };
  return {
    text: clearPrompt(inquiry),
    markup: confirmKeyboard(token, "clear"),
  };
}

export function actorFrom(from) {
  const name = normalizeUsername(from?.username);
  return name ? `@${name}` : `chat ${from?.id ?? "?"}`;
}

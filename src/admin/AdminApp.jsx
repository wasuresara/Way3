import { useEffect, useMemo, useState } from "react";
import { STATUS_LABEL } from "../../server/statuses.js";
import {
  applyLaunchTheme,
  readLaunchInitData,
  waitForInitData,
} from "../../server/telegramQuery.js";
import { DEMO_CLIENTS, DEMO_DETAILS, searchClients } from "./demoData.js";
import "./admin.css";

const SORTS = [
  { id: "last", label: "Визит" },
  { id: "inquiries", label: "Заявки" },
  { id: "booked", label: "Записаны" },
];

const ERRORS = {
  forbidden: "Нет доступа для этого аккаунта Telegram.",
  missing: "Не найдено.",
  same: "Это один и тот же клиент.",
  keep_one: "Оставьте хотя бы одну заявку у этого клиента.",
  foreign: "Заявка принадлежит другому клиенту.",
  empty: "Выберите заявки.",
  store: "База ещё не подключена.",
  hash: "Данные Telegram не прошли проверку.",
  auth_date: "Сессия Telegram устарела. Откройте «📒 Клиенты» ещё раз.",
  stale: "Сессия Telegram устарела. Откройте «📒 Клиенты» ещё раз.",
  user: "В данных Telegram нет пользователя.",
  unavailable: "Вход через Telegram сейчас недоступен.",
};

const GATE = {
  missing:
    "Данные Telegram не получены. Откройте эту страницу из Telegram кнопкой «📒 Клиенты».",
  forbidden: "Нет доступа для этого аккаунта Telegram.",
  hash: ERRORS.hash,
  auth_date: ERRORS.auth_date,
  stale: ERRORS.stale,
  user: ERRORS.user,
  unavailable: ERRORS.unavailable,
};

function berlin(iso, withTime) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: withTime ? "2-digit" : undefined,
    minute: withTime ? "2-digit" : undefined,
    hourCycle: "h23",
  }).format(new Date(iso));
}

function seenLabel(alias) {
  const first = berlin(alias.firstSeen);
  const last = berlin(alias.lastSeen);
  if (!first) return "";
  if (!last || first === last) return `с ${first}`;
  return `с ${first} · посл. ${last}`;
}

function statusText(status) {
  return STATUS_LABEL[status] || "Без статуса";
}

function variants(client, kind) {
  const rows = (client.aliases || []).filter((alias) => alias.kind === kind);
  if (rows.length) return rows;
  const value =
    kind === "phone"
      ? client.phone
      : kind === "email"
        ? client.email
        : client.name;
  return value ? [{ kind, value, firstSeen: "", lastSeen: "" }] : [];
}

function serviceLine(line) {
  const category = line.category ? `${line.category}: ` : "";
  const price = line.priceText ? ` — ${line.priceText}` : "";
  return `${category}${line.name || "Услуга"}${price}`;
}

function wish(inquiry) {
  if (!inquiry.date) return "";
  const [year, month, day] = String(inquiry.date).split("-");
  if (!year || !month || !day) return inquiry.date;
  return inquiry.time
    ? `${day}.${month}.${year}, ${inquiry.time}`
    : `${day}.${month}.${year}`;
}

async function callAdmin(path, initData, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Init-Data": initData,
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    const error = new Error(data.error || "error");
    error.code =
      data.error || (response.status === 403 ? "forbidden" : "error");
    throw error;
  }
  return data;
}

export default function AdminApp() {
  const demo = useMemo(() => {
    if (!import.meta.env.DEV) return false;
    return new URLSearchParams(window.location.search).get("demo") === "1";
  }, []);
  const [initData, setInitData] = useState("");
  const [clients, setClients] = useState([]);
  const [detail, setDetail] = useState(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("last");
  const [dir, setDir] = useState("desc");
  const [access, setAccess] = useState({ canDelete: false, canMerge: false });
  const [loading, setLoading] = useState(true);
  const [gate, setGate] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(null);
  const [mergeFor, setMergeFor] = useState("");
  const [mergeQuery, setMergeQuery] = useState("");
  const [mergeHits, setMergeHits] = useState([]);
  const [splitIds, setSplitIds] = useState([]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("admin-open");
    const previousLang = root.lang;
    root.lang = "ru";
    const meta = document.querySelector('meta[name="robots"]');
    const previousRobots = meta?.getAttribute("content");
    if (meta) meta.setAttribute("content", "noindex, nofollow");
    const previousTitle = document.title;
    document.title = "Клиенты — theWAY";
    const paint = () => applyLaunchTheme(root);
    paint();
    const telegram = window.Telegram?.WebApp;
    telegram?.ready?.();
    telegram?.expand?.();
    telegram?.onEvent?.("themeChanged", paint);
    return () => {
      telegram?.offEvent?.("themeChanged", paint);
      root.classList.remove("admin-open");
      root.lang = previousLang;
      if (meta && previousRobots) meta.setAttribute("content", previousRobots);
      document.title = previousTitle;
    };
  }, []);

  async function loadList(nextQuery, nextSort, nextDir, data) {
    if (demo) {
      setClients(searchClients(DEMO_CLIENTS, nextQuery, nextSort, nextDir));
      setAccess({ canDelete: true, canMerge: true });
      setLoading(false);
      return;
    }
    const params = new URLSearchParams({
      action: "list",
      q: nextQuery,
      sort: nextSort,
      dir: nextDir,
    });
    const body = await callAdmin(`/api/admin?${params}`, data ?? initData);
    setClients(body.clients || []);
    setAccess({
      canDelete: Boolean(body.canDelete),
      canMerge: Boolean(body.canMerge),
    });
  }

  async function openClient(id, data) {
    setError("");
    setSplitIds([]);
    setMergeFor("");
    if (demo) {
      setDetail(structuredClone(DEMO_DETAILS[id] || null));
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const body = await callAdmin(
        `/api/admin?action=client&id=${encodeURIComponent(id)}`,
        data ?? initData,
      );
      setDetail(body);
      setAccess({
        canDelete: Boolean(body.canDelete),
        canMerge: Boolean(body.canMerge),
      });
    } catch (reason) {
      setError(ERRORS[reason.code] || "Не удалось открыть клиента.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancel = false;
    async function boot() {
      if (demo) {
        await loadList("", "last", "desc", "");
        return;
      }
      const telegram = window.Telegram?.WebApp;
      telegram?.ready?.();
      telegram?.expand?.();
      const data = await waitForInitData(readLaunchInitData, 1600);
      if (cancel) return;
      applyLaunchTheme(document.documentElement);
      setInitData(data);
      if (!data) {
        setGate("missing");
        setLoading(false);
        return;
      }
      try {
        await loadList("", "last", "desc", data);
      } catch (reason) {
        if (!cancel) {
          if (GATE[reason.code]) setGate(reason.code);
          else
            setError(ERRORS[reason.code] || "Не удалось загрузить клиентов.");
        }
      } finally {
        if (!cancel) setLoading(false);
      }
    }
    boot();
    return () => {
      cancel = true;
    };
    // The first load uses the Telegram init data captured above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  function chooseSort(id) {
    const nextDir = sort === id && dir === "desc" ? "asc" : "desc";
    const nextSort = id;
    setSort(nextSort);
    setDir(nextDir);
    loadList(query, nextSort, nextDir).catch((reason) => {
      setError(ERRORS[reason.code] || "Не удалось отсортировать.");
    });
  }

  async function submitSearch(event) {
    event.preventDefault();
    setError("");
    try {
      await loadList(query, sort, dir);
    } catch (reason) {
      setError(ERRORS[reason.code] || "Ничего не найдено.");
    }
  }

  async function changeStatus(inquiryId, status) {
    setError("");
    if (demo) {
      setDetail((current) => {
        if (!current) return current;
        return {
          ...current,
          inquiries: current.inquiries.map((inquiry) => {
            if (inquiry.id !== inquiryId) return inquiry;
            return {
              ...inquiry,
              status,
              history: [
                ...inquiry.history,
                {
                  n: inquiry.history.length + 1,
                  at: "2026-12-07T12:00:00.000Z",
                  actor: "@ed",
                  type: "status",
                  label: `статус: ${STATUS_LABEL[status]}`,
                },
              ],
            };
          }),
        };
      });
      return;
    }
    try {
      await callAdmin("/api/admin", initData, {
        method: "POST",
        body: JSON.stringify({ action: "status", inquiryId, status }),
      });
      await openClient(detail.client.id);
    } catch (reason) {
      setError(ERRORS[reason.code] || "Статус не сохранился.");
    }
  }

  async function runAction(action, payload) {
    setConfirm(null);
    if (demo) {
      if (action === "delete" || action === "clear") {
        setDetail(null);
        setClients((rows) =>
          action === "delete"
            ? rows.filter((row) => row.id !== payload.clientId)
            : rows,
        );
      }
      if (action === "merge") {
        setClients((rows) => rows.filter((row) => row.id !== payload.sourceId));
        setMergeFor("");
      }
      if (action === "split") setSplitIds([]);
      return;
    }
    try {
      const result = await callAdmin("/api/admin", initData, {
        method: "POST",
        body: JSON.stringify({ action, ...payload }),
      });
      if (action === "delete") {
        setDetail(null);
        await loadList(query, sort, dir);
      } else if (action === "split") {
        await openClient(result.newClientId || detail.client.id);
      } else if (action === "merge") {
        setMergeFor("");
        await openClient(payload.targetId);
      } else {
        await openClient(detail.client.id);
      }
    } catch (reason) {
      setError(ERRORS[reason.code] || "Не получилось.");
    }
  }

  async function searchMerge(event) {
    event.preventDefault();
    if (demo) {
      setMergeHits(
        searchClients(DEMO_CLIENTS, mergeQuery, "last", "desc").filter(
          (client) => client.id !== detail.client.id,
        ),
      );
      return;
    }
    try {
      const params = new URLSearchParams({
        action: "list",
        q: mergeQuery,
        sort: "last",
        dir: "desc",
      });
      const body = await callAdmin(`/api/admin?${params}`, initData);
      setMergeHits(
        (body.clients || []).filter((client) => client.id !== detail.client.id),
      );
    } catch (reason) {
      setError(ERRORS[reason.code] || "Поиск не удался.");
    }
  }

  if (gate) {
    return (
      <main className="admin">
        <section className="admin-gate">
          <h1>Клиенты</h1>
          <p>{GATE[gate] || GATE.missing}</p>
        </section>
      </main>
    );
  }

  const client = detail?.client;
  const showList = !client;

  return (
    <main className="admin">
      {demo ? <p className="admin-banner">Демо-данные, не из базы.</p> : null}
      {showList ? (
        <>
          <div className="admin-top">
            <h1>Клиенты</h1>
            <span className="admin-count">{clients.length}</span>
          </div>
          <form className="admin-search" onSubmit={submitSearch}>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Имя, телефон или почта"
              aria-label="Поиск"
              enterKeyHint="search"
            />
            <button type="submit">Найти</button>
          </form>
          <div className="admin-sort" role="group" aria-label="Сортировка">
            {SORTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={sort === item.id ? "active" : ""}
                onClick={() => chooseSort(item.id)}
              >
                {item.label}
                {sort === item.id ? (dir === "asc" ? " ↑" : " ↓") : ""}
              </button>
            ))}
          </div>
          {error ? <p className="admin-error">{error}</p> : null}
          {loading ? <p className="admin-empty">Загрузка…</p> : null}
          {!loading && !clients.length ? (
            <p className="admin-empty">Клиентов нет.</p>
          ) : null}
          <div className="admin-list">
            {clients.map((row) => (
              <button
                key={row.id}
                type="button"
                className="admin-row"
                onClick={() => openClient(row.id)}
              >
                <div className="admin-row-head">
                  <span className="admin-name">{row.name || "Без имени"}</span>
                  <span className="admin-pill">
                    {statusText(row.lastStatus)}
                  </span>
                </div>
                {row.altNames?.length ? (
                  <div className="admin-alts">{row.altNames.join(", ")}</div>
                ) : null}
                <div className="admin-contacts">
                  {[...(row.phones || []), ...(row.emails || [])].join(" · ")}
                </div>
                <div className="admin-meta">
                  {row.inquiryCount} заяв.
                  {row.bookedCount ? ` · ${row.bookedCount} записаны` : ""}
                  {row.lastAt ? ` · ${berlin(row.lastAt)}` : ""}
                </div>
                {row.conflict ? (
                  <div className="admin-flag">
                    Телефон и почта указывают на разных клиентов
                  </div>
                ) : null}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <button
            type="button"
            className="admin-back"
            onClick={() => {
              setDetail(null);
              setError("");
              loadList(query, sort, dir).catch(() => {});
            }}
          >
            ← Клиенты
          </button>
          <article className="admin-card">
            <h1>{client.name || "Без имени"}</h1>
            <ContactBlock title="Имена" rows={variants(client, "name")} />
            <ContactBlock title="Телефоны" rows={variants(client, "phone")} />
            <ContactBlock title="Почты" rows={variants(client, "email")} />
            {detail.inquiries.some((inquiry) =>
              String(inquiry.matchFlag || "").startsWith("phone_over_email"),
            ) ? (
              <p className="admin-flag">
                Телефон совпал с этим клиентом, почта — с другим. Клиенты не
                объединены.
              </p>
            ) : null}
          </article>
          {error ? <p className="admin-error">{error}</p> : null}
          {detail.inquiries.map((inquiry) => (
            <article key={inquiry.id} className="admin-inquiry">
              <div className="admin-inquiry-head">
                <h3>
                  Заявка {inquiry.visitNo || ""} · {inquiry.id}
                </h3>
                <span className="admin-pill">{statusText(inquiry.status)}</span>
              </div>
              <p className="admin-meta">{berlin(inquiry.createdAt, true)}</p>
              {inquiry.anonymised ? (
                <p>Содержимое удалено.</p>
              ) : (
                <>
                  {inquiry.lines?.length ? (
                    <ul className="admin-lines">
                      {inquiry.lines.map((line, index) => (
                        <li key={`${inquiry.id}-${index}`}>
                          {serviceLine(line)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {inquiry.estimate ? <p>Оценка: {inquiry.estimate}</p> : null}
                  {wish(inquiry) ? <p>Желаемая дата: {wish(inquiry)}</p> : null}
                  {inquiry.contactLanguage ? (
                    <p>Язык: {inquiry.contactLanguage}</p>
                  ) : null}
                  <ol className="admin-history">
                    {(inquiry.history || []).map((entry) => (
                      <li key={`${inquiry.id}-${entry.n}`}>
                        {entry.n}. {berlin(entry.at, true)} — {entry.label} —{" "}
                        {entry.actor}
                      </li>
                    ))}
                  </ol>
                  <div className="admin-status">
                    {Object.entries(STATUS_LABEL).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => changeStatus(inquiry.id, key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {access.canDelete ? (
                    <label className="admin-check">
                      <input
                        type="checkbox"
                        checked={splitIds.includes(inquiry.id)}
                        onChange={(event) => {
                          setSplitIds((current) =>
                            event.target.checked
                              ? [...current, inquiry.id]
                              : current.filter((id) => id !== inquiry.id),
                          );
                        }}
                      />
                      Выделить эту заявку
                    </label>
                  ) : null}
                  {access.canDelete ? (
                    <div className="admin-actions">
                      <button
                        type="button"
                        className="admin-danger"
                        onClick={() =>
                          setConfirm({
                            title: "Очистить заявку?",
                            body: "Содержимое этой заявки будет стёрто. Клиент останется.",
                            action: "clear",
                            payload: { inquiryId: inquiry.id },
                          })
                        }
                      >
                        Очистить заявку
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </article>
          ))}
          {access.canMerge ? (
            <section className="admin-card">
              <h2>Объединить или разделить</h2>
              <div className="admin-actions">
                <button
                  type="button"
                  className="admin-quiet"
                  onClick={() => setMergeFor(mergeFor ? "" : client.id)}
                >
                  Объединить с…
                </button>
                <button
                  type="button"
                  className="admin-quiet"
                  disabled={!splitIds.length}
                  onClick={() =>
                    setConfirm({
                      title: "Выделить заявки?",
                      body: "Выбранные заявки станут новым клиентом. Это запишется в историю.",
                      action: "split",
                      payload: { clientId: client.id, inquiryIds: splitIds },
                    })
                  }
                >
                  Новый клиент
                </button>
                <button
                  type="button"
                  className="admin-danger"
                  onClick={() =>
                    setConfirm({
                      title: "Удалить клиента?",
                      body: "Имя, телефоны, почты и содержимое заявок будут стёрты. В истории останется отметка об удалении.",
                      action: "delete",
                      payload: { clientId: client.id },
                    })
                  }
                >
                  Удалить клиента
                </button>
              </div>
              {mergeFor ? (
                <form
                  className="admin-merge admin-block"
                  onSubmit={searchMerge}
                >
                  <input
                    value={mergeQuery}
                    onChange={(event) => setMergeQuery(event.target.value)}
                    placeholder="Кого присоединить"
                    aria-label="Поиск клиента для объединения"
                  />
                  <button type="submit">Найти</button>
                  {mergeHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      className="admin-quiet"
                      onClick={() =>
                        setConfirm({
                          title: "Объединить клиентов?",
                          body: `${hit.name || "Без имени"} будет присоединён к ${client.name || "этому клиенту"}. Заявки переедут, клиенты не сольются сами, если это разные люди.`,
                          action: "merge",
                          payload: { sourceId: hit.id, targetId: client.id },
                        })
                      }
                    >
                      {hit.name || "Без имени"} ·{" "}
                      {hit.phone || hit.email || hit.id}
                    </button>
                  ))}
                </form>
              ) : null}
            </section>
          ) : null}
        </>
      )}
      {confirm ? (
        <section className="admin-confirm" role="dialog" aria-modal="true">
          <h2>{confirm.title}</h2>
          <p>{confirm.body}</p>
          <div className="admin-confirm-actions">
            <button
              type="button"
              className="no"
              onClick={() => setConfirm(null)}
            >
              Отмена
            </button>
            <button
              type="button"
              className="yes"
              onClick={() => runAction(confirm.action, confirm.payload)}
            >
              Подтвердить
            </button>
          </div>
        </section>
      ) : null}
    </main>
  );
}

function ContactBlock({ title, rows }) {
  if (!rows.length) return null;
  return (
    <section className="admin-block">
      <h2>{title}</h2>
      {rows.map((row) => (
        <div
          className="admin-variant"
          key={`${row.kind}-${row.key || row.value}`}
        >
          <span>{row.value}</span>
          <span className="admin-seen">{seenLabel(row)}</span>
        </div>
      ))}
    </section>
  );
}

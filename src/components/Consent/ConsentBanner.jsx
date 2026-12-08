import { useEffect, useState } from "react";
import buttonStyles from "../Prices/Prices.module.css";
import { t } from "../../i18n";
import {
  CONSENT_OPEN_EVENT,
  commitConsent,
  readConsent,
} from "../../consent/consent.js";
import s from "./ConsentBanner.module.css";

const copy = {
  de: {
    title: "Cookies und Einwilligung",
    body: "Marketing (Google Ads) startet nur, wenn Sie zustimmen. Ablehnen ist genauso einfach wie akzeptieren. Die cookielose Messung von Vercel läuft unabhängig davon.",
    accept: "Alle akzeptieren",
    reject: "Alle ablehnen",
    settings: "Einstellungen",
    save: "Auswahl speichern",
    necessary: "Notwendig",
    necessaryHelp:
      "Sprache und diese Entscheidung, gespeichert auf diesem Gerät. Immer an.",
    statistics: "Statistik",
    statisticsHelp:
      "Derzeit kein Statistik-Cookie. Vercel Web Analytics und Speed Insights laufen ohne Cookies und ohne diese Zustimmung. Die Auswahl wird nur hier gespeichert.",
    marketing: "Marketing",
    marketingHelp:
      "Google Tag Manager mit Google Ads: Konversionen, Klicks und Formulardaten wie E-Mail oder Telefon. Nur nach Zustimmung.",
  },
  en: {
    title: "Cookies and consent",
    body: "Marketing (Google Ads) starts only if you agree. Rejecting is as easy as accepting. Vercel’s cookieless measurement runs either way.",
    accept: "Accept all",
    reject: "Reject all",
    settings: "Settings",
    save: "Save selection",
    necessary: "Necessary",
    necessaryHelp:
      "Language and this choice, stored on this device. Always on.",
    statistics: "Statistics",
    statisticsHelp:
      "No statistics cookie is set. Vercel Web Analytics and Speed Insights run without cookies and without this consent. The choice is stored only here.",
    marketing: "Marketing",
    marketingHelp:
      "Google Tag Manager with Google Ads: conversions, clicks, and form data such as email or phone. Only after consent.",
  },
  uk: {
    title: "Cookie та згода",
    body: "Маркетинг (Google Ads) запускається лише якщо ви погодитесь. Відхилити так само просто, як прийняти. Вимірювання Vercel без cookie працює в будь-якому разі.",
    accept: "Прийняти всі",
    reject: "Відхилити всі",
    settings: "Налаштування",
    save: "Зберегти вибір",
    necessary: "Необхідні",
    necessaryHelp:
      "Мова і це рішення зберігаються на цьому пристрої. Завжди увімкнено.",
    statistics: "Статистика",
    statisticsHelp:
      "Статистичних cookie зараз немає. Vercel Web Analytics і Speed Insights працюють без cookie і без цієї згоди. Вибір зберігається лише тут.",
    marketing: "Маркетинг",
    marketingHelp:
      "Google Tag Manager з Google Ads: конверсії, кліки та дані форм, як-от email чи телефон. Лише після згоди.",
  },
  ru: {
    title: "Cookie и согласие",
    body: "Маркетинг (Google Ads) запускается только если вы согласитесь. Отклонить так же просто, как принять. Измерение Vercel без cookie работает в любом случае.",
    accept: "Принять все",
    reject: "Отклонить все",
    settings: "Настройки",
    save: "Сохранить выбор",
    necessary: "Необходимые",
    necessaryHelp:
      "Язык и это решение хранятся на этом устройстве. Всегда включено.",
    statistics: "Статистика",
    statisticsHelp:
      "Статистических cookie сейчас нет. Vercel Web Analytics и Speed Insights работают без cookie и без этого согласия. Выбор хранится только здесь.",
    marketing: "Маркетинг",
    marketingHelp:
      "Google Tag Manager с Google Ads: конверсии, клики и данные форм, например email или телефон. Только после согласия.",
  },
  pl: {
    title: "Cookies i zgoda",
    body: "Marketing (Google Ads) startuje tylko wtedy, gdy się zgodzisz. Odrzucenie jest tak samo proste jak akceptacja. Pomiar Vercel bez cookies działa niezależnie od tego.",
    accept: "Zaakceptuj wszystkie",
    reject: "Odrzuć wszystkie",
    settings: "Ustawienia",
    save: "Zapisz wybór",
    necessary: "Niezbędne",
    necessaryHelp:
      "Język i ta decyzja, zapisane na tym urządzeniu. Zawsze włączone.",
    statistics: "Statystyka",
    statisticsHelp:
      "Nie ustawiamy teraz cookies statystycznych. Vercel Web Analytics i Speed Insights działają bez cookies i bez tej zgody. Wybór zostaje tylko tutaj.",
    marketing: "Marketing",
    marketingHelp:
      "Google Tag Manager z Google Ads: konwersje, kliknięcia i dane formularza, na przykład e-mail lub telefon. Tylko po zgodzie.",
  },
};

function readOpenRequest() {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("consent") === "open";
}

function ConsentBanner({ language = "de" }) {
  const text = t(language, copy);
  const [open, setOpen] = useState(() => readOpenRequest() || !readConsent());
  const [settings, setSettings] = useState(() => readOpenRequest());
  const [statistics, setStatistics] = useState(
    () => readConsent()?.statistics === true,
  );
  const [marketing, setMarketing] = useState(
    () => readConsent()?.marketing === true,
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("consent") === "open") {
      params.delete("consent");
      const query = params.toString();
      const next = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", next);
    }
    const onOpen = () => {
      const stored = readConsent();
      setStatistics(stored?.statistics === true);
      setMarketing(stored?.marketing === true);
      setSettings(true);
      setOpen(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, onOpen);
  }, []);

  if (!open) return null;

  const choose = (next) => {
    commitConsent(next);
    setStatistics(next.statistics);
    setMarketing(next.marketing);
    setOpen(false);
  };

  return (
    <div
      className={s.banner}
      role="dialog"
      aria-modal="false"
      aria-labelledby="consent-title"
      data-consent-banner
    >
      <div className={s.inner}>
        <h2 id="consent-title" className={s.title}>
          {text.title}
        </h2>
        <p className={s.text}>{text.body}</p>
        <div className={s.actions}>
          <button
            type="button"
            className={`${buttonStyles.button} ${s.choice}`}
            onClick={() => choose({ statistics: true, marketing: true })}
          >
            {text.accept}
          </button>
          <button
            type="button"
            className={`${buttonStyles.button} ${s.choice}`}
            onClick={() => choose({ statistics: false, marketing: false })}
          >
            {text.reject}
          </button>
          <button
            type="button"
            className={`${buttonStyles.button} ${s.choice}`}
            aria-expanded={settings}
            onClick={() => setSettings((current) => !current)}
          >
            {text.settings}
          </button>
        </div>
        {settings && (
          <div className={s.categories}>
            <label className={s.row}>
              <input type="checkbox" checked disabled />
              <span>
                <strong>{text.necessary}</strong>
                <span className={s.help}>{text.necessaryHelp}</span>
              </span>
            </label>
            <label className={s.row}>
              <input
                type="checkbox"
                checked={statistics}
                onChange={(event) => setStatistics(event.target.checked)}
              />
              <span>
                <strong>{text.statistics}</strong>
                <span className={s.help}>{text.statisticsHelp}</span>
              </span>
            </label>
            <label className={s.row}>
              <input
                type="checkbox"
                checked={marketing}
                onChange={(event) => setMarketing(event.target.checked)}
              />
              <span>
                <strong>{text.marketing}</strong>
                <span className={s.help}>{text.marketingHelp}</span>
              </span>
            </label>
            <button
              type="button"
              className={`${buttonStyles.button} ${s.choice}`}
              onClick={() => choose({ statistics, marketing })}
            >
              {text.save}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default ConsentBanner;

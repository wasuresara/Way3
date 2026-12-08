import s from "./Footer.module.css";
import pricesStyles from "../Prices/Prices.module.css";
import { t } from "../../i18n";
import { CONSENT_OPEN_EVENT } from "../../consent/consent.js";

const cookieLabel = {
  de: "Cookie-Einstellungen",
  en: "Cookie settings",
  uk: "Налаштування cookie",
  ru: "Настройки cookie",
  pl: "Ustawienia cookies",
};

const Footer = ({ publicBeta = false, language = "de" }) => {
  return (
    <footer className={s.footer}>
      <p>
        <span className={s.version}>
          {publicBeta ? "v1.1.0 · публичная бета" : "v1.1.0"}
        </span>
      </p>
      <div className={s.legal}>
        <a href="/dsgvo.html" className={pricesStyles.button}>
          Datenschutzerklärung
        </a>
        <a href="/impressum.html" className={pricesStyles.button}>
          Impressum
        </a>
        <button
          type="button"
          className={pricesStyles.button}
          onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
        >
          {t(language, cookieLabel)}
        </button>
      </div>
    </footer>
  );
};

export default Footer;

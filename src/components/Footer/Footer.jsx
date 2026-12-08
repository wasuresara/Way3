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

const Footer = ({ language = "de" }) => {
  return (
    <footer className={s.footer}>
      <picture className={s.photo}>
        <source
          type="image/webp"
          srcSet="/footer/window-800.webp 800w, /footer/window-1600.webp 1600w"
          sizes="(max-width: 767px) 100vw, 520px"
        />
        <img
          src="/footer/window-1600.jpg"
          srcSet="/footer/window-800.jpg 800w, /footer/window-1600.jpg 1600w"
          sizes="(max-width: 767px) 100vw, 520px"
          width={1600}
          height={800}
          alt="theWAY Berlin"
          loading="lazy"
          decoding="async"
        />
      </picture>
      <div className={s.bar}>
        <p>
          <span className={s.version}>v1.1.0</span>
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
      </div>
    </footer>
  );
};

export default Footer;

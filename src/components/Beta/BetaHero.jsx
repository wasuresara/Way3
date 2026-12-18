import s from "./BetaHero.module.css";
import { t } from "../../i18n";

const ITEMS = [
  {
    id: "home",
    label: {
      de: "Über uns",
      en: "About us",
      uk: "Про нас",
      ru: "О нас",
      pl: "O nas",
    },
  },
  {
    id: "prices",
    label: {
      de: "Preise",
      en: "Prices",
      uk: "Ціни",
      ru: "Цены",
      pl: "Cennik",
    },
  },
  {
    id: "team",
    label: {
      de: "Team",
      en: "Team",
      uk: "Команда",
      ru: "Команда",
      pl: "Zespół",
    },
  },
  {
    id: "karriere",
    label: {
      de: "Stuhl mieten",
      en: "Rent a chair",
      uk: "Оренда крісла",
      ru: "Аренда кресла",
      pl: "Wynajem fotela",
    },
  },
];

const navLabel = {
  de: "Bereiche",
  en: "Sections",
  uk: "Розділи",
  ru: "Разделы",
  pl: "Sekcje",
};

function BetaHero({ language = "de", onNavigate }) {
  return (
    <section className={s.screen}>
      <p className={s.wordmark}>theWAY</p>
      <nav className={s.nav} aria-label={t(language, navLabel)}>
        {ITEMS.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className={s.link}
            onClick={(event) => {
              event.preventDefault();
              onNavigate(item.id);
            }}
          >
            {t(language, item.label)}
          </a>
        ))}
      </nav>
    </section>
  );
}

export default BetaHero;

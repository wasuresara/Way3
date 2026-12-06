import s from "./Links.module.css";
import { t } from "../../i18n";
import { SALON } from "../../salonFacts";

const links = [
  {
    href: "https://www.instagram.com/theway.berlin/",
    label: "Instagram",
  },
  {
    href: "https://maps.app.goo.gl/rhiztmrSESHvT2rU6",
    label: "Google Maps",
  },
  {
    href: SALON.treatwell,
    label: "Treatwell",
  },
];

function Links({ language, scrollToSection, beta = false }) {
  const inquiryLabel = t(language, {
    de: "Anfrage stellen",
    en: "Make a request",
    uk: "Залишити запит",
    ru: "Оставить заявку",
    pl: "Zostaw zapytanie",
  });

  return (
    <div className={s.linksWrapper}>
      <a
        href="#linksModal"
        className={s.lgb}
        onClick={(event) => {
          event.preventDefault();
          scrollToSection("linksModal");
        }}
      >
        {beta && <span className={s.glint} aria-hidden="true" />}
        {beta ? <span>{inquiryLabel}</span> : inquiryLabel}
      </a>
      {links.map((link) => (
        <a
          key={link.label}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className={s.lgb}
        >
          {link.label}
        </a>
      ))}
    </div>
  );
}

export default Links;

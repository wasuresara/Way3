import s from "./Links.module.css";
import { t } from "../../i18n";
import {
  INQUIRY_LABEL,
  SALON,
  TREATWELL_BOOKING_ENABLED,
} from "../../salonFacts";

const links = [
  {
    href: "https://www.instagram.com/theway.berlin/",
    label: "Instagram",
  },
  {
    href: "https://maps.app.goo.gl/rhiztmrSESHvT2rU6",
    label: "Google Maps",
  },
  ...(TREATWELL_BOOKING_ENABLED
    ? [
        {
          href: SALON.treatwell,
          label: "Treatwell",
        },
      ]
    : []),
];

function Links({ language, scrollToSection }) {
  const inquiryLabel = t(language, INQUIRY_LABEL);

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
        <span className={s.glint} aria-hidden="true" />
        <span>{inquiryLabel}</span>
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

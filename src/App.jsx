import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import "./App.css";
import About from "./components/About/About";
import Highlights from "./components/Highlights/Highlights";
import About2 from "./components/About2/About2";
import Links from "./components/Links/Links";
import Footer from "./components/Footer/Footer";
import ConsentBanner from "./components/Consent/ConsentBanner";
import InquiryForm from "./components/Inquiry/InquiryForm";
import Staff from "./components/Staff/Staff";
import Prices from "./components/Prices/Prices";
import Karriere from "./components/Karriere/Karriere";
import BetaHero from "./components/Beta/BetaHero";
import { t } from "./i18n";
import "./beta.css";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { CHATBOT_ENABLED, publicSameAs } from "./salonFacts";
import { readChatPreview } from "./chatPreview";

const Chat = lazy(() => import("./components/Chat/Chat"));

const LANGUAGES = [
  { code: "de", label: "DE" },
  { code: "en", label: "EN" },
  { code: "uk", label: "УКР", fullName: "Українська" },
  { code: "ru", label: "РУ", fullName: "Русский" },
  { code: "pl", label: "PL", fullName: "Polski" },
];

const NAV_ITEMS = [
  {
    id: "home",
    label: {
      de: "Hauptseite",
      en: "Home",
      uk: "Головна",
      ru: "Главная",
      pl: "Strona główna",
    },
  },
  {
    id: "prices",
    label: { de: "Preise", en: "Prices", uk: "Ціни", ru: "Цены", pl: "Cennik" },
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
      de: "Platz mieten",
      en: "Rent a place",
      uk: "Оренда місця",
      ru: "Аренда места",
      pl: "Wynajem miejsca",
    },
  },
];

const SEO = {
  title: {
    de: "Friseur Prenzlauer Berg | theWAY Berlin",
    en: "Hair Salon Prenzlauer Berg | theWAY Berlin",
    uk: "Перукарня Prenzlauer Berg | theWAY Berlin",
    ru: "Парикмахерская Prenzlauer Berg | theWAY Berlin",
    pl: "Fryzjer Prenzlauer Berg | theWAY Berlin",
  },
  description: {
    de: "Friseur in Berlin Prenzlauer Berg: Haarschnitt, Farbe, Balayage, Maniküre & mehr. Jetzt Termin buchen.",
    en: "Hair salon in Berlin Prenzlauer Berg: haircut, color, balayage, manicure & more. Book now.",
    uk: "Перукарня в Берліні, Prenzlauer Berg: стрижка, фарбування, балаяж, манікюр і не тільки. Запишіться зараз.",
    ru: "Парикмахерская в Берлине, Prenzlauer Berg: стрижка, окрашивание, балаяж, маникюр и не только. Запишитесь сейчас.",
    pl: "Fryzjer w Berlinie, Prenzlauer Berg: strzyżenie, kolor, balayage, manicure i nie tylko. Umów się teraz.",
  },
};

const OG_LOCALE = {
  de: "de_DE",
  en: "en_GB",
  uk: "uk_UA",
  ru: "ru_RU",
  pl: "pl_PL",
};

function ensureMeta(selector, attribute, value) {
  let el = document.querySelector(selector);
  if (!el) {
    el = document.createElement("meta");
    const [attr, attrValue] = attribute;
    el.setAttribute(attr, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute("content", value);
  return el;
}

function LanguageOptions({ language, onChange }) {
  return LANGUAGES.map((item) => (
    <button
      key={item.code}
      type="button"
      onClick={() => onChange(item.code)}
      className={`LanguageSwitcher language-option${language === item.code ? " active" : ""}`}
      aria-label={item.fullName}
      title={item.fullName}
    >
      {item.label}
    </button>
  ));
}

function App({ language: routeLanguage = "de", beta = false }) {
  const navigate = useNavigate();
  const [language, setLanguage] = useState(routeLanguage);
  const [chatPreview] = useState(() => readChatPreview());
  const showChat = CHATBOT_ENABLED || chatPreview;
  const [isLanguageMenuOpen, setIsLanguageMenuOpen] = useState(false);
  const dropdownRef = useRef(null);
  const scrollRequest = useRef(0);
  const isMobile = useMediaQuery("(max-width: 767px)");
  const [openSection, setOpenSection] = useState(null);

  useEffect(() => {
    setLanguage(routeLanguage);
    localStorage.setItem("language", routeLanguage);
  }, [routeLanguage]);

  useEffect(() => {
    if (!isMobile) setIsLanguageMenuOpen(false);
  }, [isMobile]);

  useEffect(() => {
    document.documentElement.classList.toggle("beta", beta);
    return () => document.documentElement.classList.remove("beta");
  }, [beta]);

  useEffect(() => {
    if (beta) {
      document.documentElement.style.removeProperty("--sticky-header");
      return undefined;
    }
    const header = document.querySelector(".buttonBox");
    if (!header) return undefined;
    const apply = () => {
      const height = Math.ceil(header.getBoundingClientRect().height);
      document.documentElement.style.setProperty(
        "--sticky-header",
        `${height}px`,
      );
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => observer.disconnect();
  }, [beta]);

  useEffect(() => {
    if (!isLanguageMenuOpen) return;
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsLanguageMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isLanguageMenuOpen]);

  useEffect(() => {
    const title = t(language, SEO.title);
    const description = t(language, SEO.description);
    document.title = title;
    document.documentElement.lang = language;

    ensureMeta(
      'meta[name="description"]',
      ["name", "description"],
      description,
    );
    ensureMeta('meta[property="og:title"]', ["property", "og:title"], title);
    ensureMeta(
      'meta[property="og:description"]',
      ["property", "og:description"],
      description,
    );
    ensureMeta(
      'meta[property="og:url"]',
      ["property", "og:url"],
      window.location.href,
    );
    ensureMeta(
      'meta[property="og:locale"]',
      ["property", "og:locale"],
      OG_LOCALE[language] ?? OG_LOCALE.de,
    );

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    const stem = language === "de" ? "/" : `/${language}`;
    const path = beta ? `${stem === "/" ? "" : stem}/beta` : stem;
    canonical.setAttribute("href", `${window.location.origin}${path}`);
    ensureMeta(
      'meta[name="robots"]',
      ["name", "robots"],
      beta
        ? "noindex, nofollow"
        : "index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1",
    );
  }, [language, beta]);

  useEffect(() => {
    const node = document.querySelector('script[type="application/ld+json"]');
    if (!node) return;
    let data;
    try {
      data = JSON.parse(node.textContent);
    } catch {
      return;
    }
    const next = publicSameAs(data.sameAs);
    const current = Array.isArray(data.sameAs) ? data.sameAs : [];
    if (JSON.stringify(current) === JSON.stringify(next)) return;
    data.sameAs = next;
    node.textContent = JSON.stringify(data);
  }, []);

  const toggleBetaSection = (id) => {
    setOpenSection((current) => (current === id ? null : id));
  };

  const handleLanguageChange = (lang) => {
    setIsLanguageMenuOpen(false);
    if (lang === language) return;
    setLanguage(lang);
    const stem = lang === "de" ? "/" : `/${lang}`;
    navigate(stem);
  };

  const scrollToSection = (sectionId) => {
    const element = document.getElementById(sectionId);
    if (!element) return;

    const requestId = ++scrollRequest.current;

    const destination = () => {
      const header = document.querySelector(".buttonBox");
      const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
      return Math.max(
        0,
        element.getBoundingClientRect().top + window.scrollY - headerBottom,
      );
    };

    let lastTop = destination();
    const align = (behavior) => {
      if (scrollRequest.current !== requestId) return;
      const top = destination();
      lastTop = top;
      if (Math.abs(window.scrollY - top) < 1) return;
      window.scrollTo({ top, behavior });
    };

    align("smooth");

    const observer = new ResizeObserver(() => {
      if (scrollRequest.current !== requestId) {
        observer.disconnect();
        return;
      }
      if (Math.abs(destination() - lastTop) > 4) align("auto");
    });
    observer.observe(document.body);

    const finish = () => {
      if (scrollRequest.current !== requestId) return;
      align("auto");
    };
    window.addEventListener("scrollend", finish, { once: true });
    window.setTimeout(() => {
      observer.disconnect();
      window.removeEventListener("scrollend", finish);
      finish();
    }, 2500);
  };

  const navItems = [
    NAV_ITEMS[0],
    NAV_ITEMS.find((item) => item.id === "team"),
    NAV_ITEMS.find((item) => item.id === "prices"),
    ...NAV_ITEMS.filter(
      (item) => !["home", "team", "prices"].includes(item.id),
    ),
  ];

  const page = (
    <>
      <About language={language} />
      <Links language={language} scrollToSection={scrollToSection} />
      <Highlights language={language} />
      <Staff language={language} gallery />
      <section className="SpaceSection"></section>
      <Prices language={language} scrollToSection={scrollToSection} />
      <section className="SpaceSection"></section>
      <About2 language={language} />
      <Links language={language} scrollToSection={scrollToSection} />
      <InquiryForm language={language} />
      <Toaster position="bottom-center" reverseOrder={false} />
      <section className="SpaceSection"></section>
      <Karriere language={language} />
      <Footer language={language} />
    </>
  );

  return (
    <div>
      {beta ? (
        <BetaHero
          language={language}
          openId={openSection}
          onToggle={toggleBetaSection}
          scrollToSection={scrollToSection}
        />
      ) : (
        <div className="buttonBox">
          <nav>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="LanguageSwitcher"
                onClick={() => scrollToSection(item.id)}
              >
                {t(language, item.label)}
              </button>
            ))}
          </nav>
          {!isMobile && (
            <nav className="language-nav">
              <div className="language-dropdown" ref={dropdownRef}>
                <LanguageOptions
                  language={language}
                  onChange={handleLanguageChange}
                />
              </div>
            </nav>
          )}
          {isMobile && (
            <div className="mobile-language-container">
              <div className="language-dropdown" ref={dropdownRef}>
                <button
                  type="button"
                  className="LanguageSwitcher language-toggle"
                  onClick={() => setIsLanguageMenuOpen((open) => !open)}
                  aria-expanded={isLanguageMenuOpen}
                  aria-label={
                    LANGUAGES.find((item) => item.code === language)?.fullName
                  }
                  title={
                    LANGUAGES.find((item) => item.code === language)?.fullName
                  }
                >
                  {LANGUAGES.find((item) => item.code === language)?.label}
                </button>
                {isLanguageMenuOpen && (
                  <div className="language-dropdown-menu">
                    <LanguageOptions
                      language={language}
                      onChange={handleLanguageChange}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="Wrapper">
        {beta ? null : page}
        {showChat && (
          <Suspense fallback={null}>
            <Chat language={language} />
          </Suspense>
        )}
        <ConsentBanner language={language} />
      </div>
    </div>
  );
}

export default App;

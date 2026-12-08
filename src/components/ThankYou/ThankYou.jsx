import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { t } from "../../i18n";
import { homePath } from "../../thankYouPath";
import buttonStyles from "../LinksModal/LinksModal.module.css";
import Footer from "../Footer/Footer";
import ConsentBanner from "../Consent/ConsentBanner";
import s from "./ThankYou.module.css";

const copy = {
  de: {
    titleTag: "Danke | theWAY Berlin",
    heading: "Danke für deine Nachricht.",
    body: "Wir haben deine Anfrage erhalten und melden uns in Kürze bei dir.",
    back: "Zurück",
  },
  en: {
    titleTag: "Thank you | theWAY Berlin",
    heading: "Thank you for your message.",
    body: "We have received your request and will get back to you shortly.",
    back: "Back",
  },
  uk: {
    titleTag: "Дякуємо | theWAY Berlin",
    heading: "Дякуємо за ваше повідомлення.",
    body: "Ми отримали ваш запит і незабаром зв’яжемося з вами.",
    back: "Назад",
  },
  ru: {
    titleTag: "Спасибо | theWAY Berlin",
    heading: "Спасибо за ваше сообщение.",
    body: "Мы получили вашу заявку и скоро свяжемся с вами.",
    back: "Назад",
  },
  pl: {
    titleTag: "Dziękujemy | theWAY Berlin",
    heading: "Dziękujemy za wiadomość.",
    body: "Otrzymaliśmy Twoje zapytanie i wkrótce się odezwiemy.",
    back: "Wróć",
  },
};

function sameSiteReferrer() {
  try {
    if (!document.referrer) return false;
    const ref = new URL(document.referrer);
    return (
      ref.origin === window.location.origin &&
      ref.pathname !== window.location.pathname
    );
  } catch {
    return false;
  }
}

function ThankYou({ language = "de" }) {
  const navigate = useNavigate();
  const text = t(language, copy);

  useEffect(() => {
    document.title = text.titleTag;
    document.documentElement.lang = language;
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.setAttribute("name", "robots");
      document.head.appendChild(robots);
    }
    robots.setAttribute("content", "noindex, nofollow");
  }, [language, text.titleTag]);

  const goBack = () => {
    const idx = window.history.state?.idx;
    const cameFromSite =
      (typeof idx === "number" && idx > 0) ||
      (window.history.length > 1 && sameSiteReferrer());
    if (cameFromSite) {
      navigate(-1);
      return;
    }
    navigate(homePath(language));
  };

  return (
    <div className={s.page}>
      <main className={s.main}>
        <p className={s.kicker}>theWAY Berlin</p>
        <h1 className={s.heading}>{text.heading}</h1>
        <p className={s.body}>{text.body}</p>
        <button
          type="button"
          className={`${buttonStyles.buttonMain} ${s.back}`}
          onClick={goBack}
        >
          <span>{text.back}</span>
        </button>
      </main>
      <Footer language={language} />
      <ConsentBanner language={language} />
    </div>
  );
}

export default ThankYou;

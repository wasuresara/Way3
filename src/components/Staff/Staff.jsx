import { useCallback, useEffect, useRef, useState } from "react";
import s from "./Staff.module.css";
import SvitlanaPhoto from "./Svitlana.jpeg";
import MaratPhoto from "./Marat.jpeg";
import { staffMembers } from "./StaffData";
import { t } from "../../i18n";

const photos = {
  "Svitlana.jpeg": SvitlanaPhoto,
  "Marat.jpeg": MaratPhoto,
};

const soon = {
  de: "Demnächst",
  en: "Coming soon",
  uk: "Скоро",
  ru: "Скоро",
  pl: "Wkrótce",
};

const galleryCopy = {
  de: {
    open: "Arbeiten ansehen",
    close: "Galerie schließen",
    prev: "Vorheriges Foto",
    next: "Nächstes Foto",
    photo: "Foto",
  },
  en: {
    open: "View work",
    close: "Close gallery",
    prev: "Previous photo",
    next: "Next photo",
    photo: "Photo",
  },
  uk: {
    open: "Дивитися роботи",
    close: "Закрити галерею",
    prev: "Попереднє фото",
    next: "Наступне фото",
    photo: "Фото",
  },
  ru: {
    open: "Смотреть работы",
    close: "Закрыть галерею",
    prev: "Предыдущее фото",
    next: "Следующее фото",
    photo: "Фото",
  },
  pl: {
    open: "Zobacz prace",
    close: "Zamknij galerię",
    prev: "Poprzednie zdjęcie",
    next: "Następne zdjęcie",
    photo: "Zdjęcie",
  },
};

function WorkGallery({ member, language, onClose }) {
  const works = member.works || [];
  const copy = t(language, galleryCopy);
  const rootRef = useRef(null);
  const trackRef = useRef(null);
  const indexRef = useRef(0);
  const sliding = useRef(false);
  const [index, setIndex] = useState(0);

  const go = useCallback(
    (next) => {
      const count = works.length;
      if (!count) return;
      const at = (next + count) % count;
      indexRef.current = at;
      setIndex(at);
      const track = trackRef.current;
      const slide = track?.children[at];
      if (!slide || !track) return;
      sliding.current = true;
      track.scrollTo({ left: slide.offsetLeft, behavior: "smooth" });
      window.setTimeout(() => {
        sliding.current = false;
      }, 450);
    },
    [works.length],
  );

  useEffect(() => {
    rootRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        go(indexRef.current + 1);
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(indexRef.current - 1);
      }
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, onClose]);

  const onScroll = () => {
    if (sliding.current) return;
    const track = trackRef.current;
    if (!track) return;
    const width = track.clientWidth || 1;
    const at = Math.round(track.scrollLeft / width);
    indexRef.current = at;
    setIndex(at);
  };

  if (works.length === 0) {
    return (
      <div className={s.gallery} onClick={(event) => event.stopPropagation()}>
        <p className={s.soon}>{t(language, soon)}</p>
        <button type="button" className={s.galleryClose} onClick={onClose}>
          {copy.close}
        </button>
      </div>
    );
  }

  return (
    <div
      className={s.gallery}
      ref={rootRef}
      tabIndex={-1}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className={s.galleryTop}>
        <p className={s.counter}>
          {index + 1} / {works.length}
        </p>
        <button type="button" className={s.galleryClose} onClick={onClose}>
          {copy.close}
        </button>
      </div>
      <div className={s.stage}>
        <button
          type="button"
          className={s.arrow}
          aria-label={copy.prev}
          onClick={() => go(index - 1)}
        >
          ‹
        </button>
        <div className={s.track} ref={trackRef} onScroll={onScroll}>
          {works.map((work, slide) => (
            <div className={s.slide} key={`${member.id}-${slide}`}>
              {work.src ? (
                <img src={work.src} alt={work.alt || ""} />
              ) : (
                <div className={s.placeholder} aria-hidden="true">
                  <span>
                    {copy.photo} {slide + 1}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          className={s.arrow}
          aria-label={copy.next}
          onClick={() => go(index + 1)}
        >
          ›
        </button>
      </div>
      <div className={s.dots}>
        {works.map((work, slide) => (
          <button
            key={`${member.id}-dot-${slide}`}
            type="button"
            className={slide === index ? s.dotActive : s.dot}
            aria-label={`${copy.photo} ${slide + 1}`}
            onClick={() => go(slide)}
          />
        ))}
      </div>
    </div>
  );
}

function Staff({ language = "de" }) {
  const [isOpen, setIsOpen] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const title = t(language, {
    de: "Unser Team",
    en: "Our Team",
    uk: "Наша команда",
    ru: "Наша команда",
    pl: "Nasz zespół",
  });

  return (
    <div id="team">
      <h2 className={s.sectionTitle}>{title}</h2>
      <p className={s.sectionOverview}>
        {t(language, {
          de: "Bei The Way bietet unser erfahrenes Team maßgeschneiderte, hochwertige Dienstleistungen, um Ihren Stil und Ihre Individualität zu unterstreichen. Hier ist ein Überblick über unsere talentierten Fachkräfte:",
          en: "At The Way, our skilled team delivers personalized, high-quality services to enhance your style and individuality. Here's a snapshot of our talented professionals:",
          uk: "У The Way наша досвідчена команда створює індивідуальні послуги високої якості, щоб підкреслити ваш стиль і характер. Ось короткий портрет наших майстрів:",
          ru: "В The Way наша опытная команда создаёт индивидуальные услуги высокого качества, чтобы подчеркнуть ваш стиль и характер. Вот короткий портрет наших мастеров:",
          pl: "W The Way nasz doświadczony zespół tworzy indywidualne usługi wysokiej jakości, żeby podkreślić Twój styl i charakter. Oto krótki portret naszych specjalistów:",
        })}
      </p>
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className={s.button}
      >
        {isOpen
          ? t(language, {
              de: "Schließen",
              en: "Close",
              uk: "Закрити",
              ru: "Закрыть",
              pl: "Zamknij",
            })
          : title}
      </button>
      {isOpen && (
        <div className={s.TableContainer}>
          {staffMembers.map((member) => (
            <div key={member.id} className={s.personBox}>
              <button
                type="button"
                className={s.cardToggle}
                aria-expanded={expandedId === member.id}
                onClick={() =>
                  setExpandedId((current) =>
                    current === member.id ? null : member.id,
                  )
                }
              >
                {photos[member.image] && (
                  <img
                    src={photos[member.image]}
                    alt={`${member.name} Photo`}
                    className={s.teamMemberImage}
                    loading="lazy"
                    decoding="async"
                  />
                )}
                <span className={s.textSection}>
                  <span className={s.nameText}>{member.name}</span>
                  <span className={s.tagList}>
                    <span className={s.tags}>{member.pronouns}</span>
                    {(member.tags[language] || member.tags.de).map((tag) => (
                      <span key={tag} className={s.tags}>
                        {tag}
                      </span>
                    ))}
                  </span>
                  <span className={s.about}>
                    {member.description[language] || member.description.de}
                  </span>
                  <span className={s.viewWork}>
                    {t(language, galleryCopy).open}
                  </span>
                </span>
              </button>
              {expandedId === member.id && (
                <WorkGallery
                  member={member}
                  language={language}
                  onClose={() => setExpandedId(null)}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default Staff;

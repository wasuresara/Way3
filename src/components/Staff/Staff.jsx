import { useRef, useState } from "react";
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
  const trackRef = useRef(null);
  const drag = useRef(null);

  const onPointerDown = (event) => {
    if (event.pointerType === "touch") return;
    const track = trackRef.current;
    if (!track) return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      left: track.scrollLeft,
    };
    track.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event) => {
    if (!drag.current || drag.current.id !== event.pointerId) return;
    const track = trackRef.current;
    if (!track) return;
    track.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
  };

  const onPointerUp = (event) => {
    if (drag.current?.id === event.pointerId) drag.current = null;
  };

  if (works.length === 0) {
    return (
      <div className={s.gallery} onClick={(event) => event.stopPropagation()}>
        <p className={s.soon}>{t(language, soon)}</p>
        <button type="button" className={s.button} onClick={onClose}>
          {copy.close}
        </button>
      </div>
    );
  }

  return (
    <div className={s.gallery} onClick={(event) => event.stopPropagation()}>
      <div
        className={s.track}
        ref={trackRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {works.map((work, slide) => (
          <div className={s.slide} key={`${member.id}-${slide}`}>
            {work.src ? (
              <img src={work.src} alt={work.alt || ""} draggable={false} />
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
      <button type="button" className={s.button} onClick={onClose}>
        {copy.close}
      </button>
    </div>
  );
}

function Staff({ language = "de", gallery = false }) {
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
            <div
              key={member.id}
              className={s.personBox}
              onClick={
                gallery
                  ? () =>
                      setExpandedId((current) =>
                        current === member.id ? null : member.id,
                      )
                  : undefined
              }
            >
              <div className={s.cardBody}>
                {photos[member.image] && (
                  <img
                    src={photos[member.image]}
                    alt={`${member.name} Photo`}
                    className={s.teamMemberImage}
                    loading="lazy"
                    decoding="async"
                  />
                )}
                <div className={s.textSection}>
                  <h2 className={s.nameText}>{member.name}</h2>
                  <ul>
                    <li className={s.tags}>{member.pronouns}</li>
                    {(member.tags[language] || member.tags.de).map((tag) => (
                      <li key={tag} className={s.tags}>
                        {tag}
                      </li>
                    ))}
                  </ul>
                  <p className={s.about}>
                    {member.description[language] || member.description.de}
                  </p>
                  {gallery && (
                    <button
                      type="button"
                      className={s.button}
                      aria-expanded={expandedId === member.id}
                      onClick={(event) => {
                        event.stopPropagation();
                        setExpandedId((current) =>
                          current === member.id ? null : member.id,
                        );
                      }}
                    >
                      {expandedId === member.id
                        ? t(language, galleryCopy).close
                        : t(language, galleryCopy).open}
                    </button>
                  )}
                </div>
              </div>
              {gallery && expandedId === member.id && (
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

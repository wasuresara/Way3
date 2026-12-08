import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-hot-toast";
import { t } from "../../i18n";
import { thankYouPath } from "../../thankYouPath";
import formStyles from "../LinksModal/LinksModal.module.css";
import copy from "./inquiryCopy";
import {
  CONTACT_LANGUAGES,
  HAIR_LENGTHS,
  MAX_DAYS_AHEAD,
  defaultContactLanguage,
  MAX_SERVICES,
  addDays,
  berlinNow,
  categories,
  isSunday,
  lockedLength,
  menuFor,
  normalizeInquiry,
  present,
  presentMenu,
  quoteSelection,
  serviceNeedsLength,
  slotsForDate,
} from "./inquiryCatalog.js";
import s from "./InquiryForm.module.css";
import { submitInquiry } from "./submitInquiry";

const ERROR_KEY = {
  name: "nameError",
  contact: "contactError",
  services: "serviceError",
  length: "lengthError",
  date: "dateError",
  past: "pastError",
  sunday: "sundayError",
  time: "timeError",
  closed: "noSlots",
  rate_limited: "rateError",
  send_failed: "sendError",
  too_large: "sendError",
  bad_request: "sendError",
};

const WISH_LOCALE = {
  de: "de-DE",
  en: "en-GB",
  uk: "uk-UA",
  ru: "ru-RU",
  pl: "pl-PL",
};

function revealChip(button) {
  const slot = button.closest("[data-slot]");
  const scroller = button.closest("[data-strip]");
  if (!slot || !scroller) return;
  const slotBox = slot.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  if (slotBox.width > view.width + 1) {
    if (Math.abs(slotBox.left - view.left) > 1) {
      scroller.scrollLeft -= view.left - slotBox.left;
    }
    return;
  }
  if (slotBox.left < view.left - 1) {
    scroller.scrollLeft -= view.left - slotBox.left;
  } else if (slotBox.right > view.right + 1) {
    scroller.scrollLeft += slotBox.right - view.right;
  }
}

function ChipButton({ pressed, children, ariaLabel, onClick }) {
  return (
    <div className={s.slot} data-slot="">
      <button
        type="button"
        className={`${formStyles.buttonMain} ${s.chip}${pressed ? ` ${s.pressed}` : ""}`}
        aria-pressed={pressed}
        aria-label={ariaLabel}
        onClick={(event) => {
          onClick();
          revealChip(event.currentTarget);
        }}
      >
        <span>{children}</span>
      </button>
    </div>
  );
}

function SubmitButton({ className, sending, label, form }) {
  return (
    <button
      className={`${formStyles.buttonMain} ${s.submit} ${className}`}
      type="submit"
      form={form}
      disabled={sending}
    >
      <span className={s.glint} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function errorToast(message) {
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  toast.error(message, {
    style: {
      borderRadius: "12px",
      background: dark ? "#2a2a2a" : "#fff",
      color: dark ? "#fff" : "#d32f2f",
      fontWeight: "bold",
      fontSize: "0.98em",
      boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
      border: "1.5px solid #d32f2f",
      padding: "10px 16px",
    },
    duration: 3500,
  });
}

function formatWishDate(iso, language) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "";
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(WISH_LOCALE[language] || "de-DE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function contactGate(name, email, phone) {
  const nameMissing = !String(name).trim();
  const emailTrim = String(email).trim();
  const phoneTrim = String(phone).trim();
  const emailBad =
    Boolean(emailTrim) &&
    (emailTrim.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim));
  const digits = phoneTrim.replace(/\D/g, "");
  const phoneBad =
    Boolean(phoneTrim) && (digits.length < 6 || digits.length > 20);
  const contactMissing = !emailTrim && !phoneTrim;
  const contactProblem = contactMissing || emailBad || phoneBad;
  return {
    name: nameMissing,
    email: emailBad || contactMissing,
    phone: phoneBad || contactMissing,
    contactProblem,
    blocked: nameMissing || contactProblem,
  };
}

function InquiryForm({ language = "de" }) {
  const navigate = useNavigate();
  const text = t(language, copy);
  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const phoneRef = useRef(null);
  const focusField = useRef("name");
  const [category, setCategory] = useState("");
  const [lengthId, setLengthId] = useState("");
  const [selected, setSelected] = useState([]);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [contactLanguage, setContactLanguage] = useState(() =>
    defaultContactLanguage(language),
  );
  const contactTouched = useRef(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [hpField, setHpField] = useState("");
  const [sending, setSending] = useState(false);
  const [revealed, setRevealed] = useState({
    name: false,
    email: false,
    phone: false,
  });
  const [issues, setIssues] = useState({
    name: false,
    email: false,
    phone: false,
  });
  const [focusTick, setFocusTick] = useState(0);

  const today = berlinNow().date;
  const maxDate = addDays(today, MAX_DAYS_AHEAD);
  const slots = useMemo(() => (date ? slotsForDate(date) : []), [date]);
  const menu = useMemo(() => {
    if (!category) return [];
    return menuFor(category)
      .map((id) => presentMenu(id, lengthId, language))
      .filter((item) => item?.available);
  }, [category, lengthId, language]);
  const quote = useMemo(
    () => quoteSelection(selected, lengthId, language),
    [selected, lengthId, language],
  );
  const needsLength = selected.some((id) => serviceNeedsLength(id));
  const contactOpen = revealed.name || revealed.email || revealed.phone;
  const lengthItem = HAIR_LENGTHS.find((item) => item.id === lengthId);
  const lengthText = lengthItem ? t(language, lengthItem.label) : "";
  const wishParts = [formatWishDate(date, language), time].filter(Boolean);

  useEffect(() => {
    if (time && !slots.includes(time)) setTime("");
  }, [slots, time]);

  useEffect(() => {
    if (!contactTouched.current) {
      setContactLanguage(defaultContactLanguage(language));
    }
  }, [language]);

  useEffect(() => {
    if (!focusTick) return;
    const field = {
      name: nameRef,
      email: emailRef,
      phone: phoneRef,
    }[focusField.current];
    const el = field?.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    el.scrollIntoView({
      block: "center",
      behavior: reduce ? "auto" : "smooth",
    });
  }, [focusTick]);

  const dateIssue = !date
    ? ""
    : date < today
      ? "past"
      : isSunday(date)
        ? "sunday"
        : "";

  const chooseLength = (id) => {
    setLengthId(id);
    setSelected((current) =>
      current.filter((key) => present(key, id, language)?.available),
    );
  };

  const toggle = (id) => {
    if (selected.includes(id)) {
      setSelected((current) => current.filter((key) => key !== id));
      return;
    }
    const locked = lockedLength(id);
    const base = locked
      ? selected.filter((key) => present(key, locked, language)?.available)
      : selected;
    if (base.length >= MAX_SERVICES) {
      errorToast(text.maxError);
      return;
    }
    if (locked) setLengthId(locked);
    setSelected([...base, id]);
  };

  const relaxIssues = (nextName, nextEmail, nextPhone) => {
    const gate = contactGate(nextName, nextEmail, nextPhone);
    setIssues((current) => ({
      name: current.name && gate.name,
      email: current.email && gate.email,
      phone: current.phone && gate.phone,
    }));
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (sending) return;
    const gate = contactGate(name, email, phone);
    if (gate.blocked) {
      setRevealed((current) => ({
        name: current.name || gate.name,
        email: current.email || gate.contactProblem,
        phone: current.phone || gate.contactProblem,
      }));
      setIssues({
        name: gate.name,
        email: gate.email,
        phone: gate.phone,
      });
      focusField.current = gate.name ? "name" : gate.email ? "email" : "phone";
      setFocusTick((tick) => tick + 1);
      return;
    }
    const payload = {
      name,
      email,
      phone,
      language,
      contactLanguage,
      hairLength: lengthId,
      services: selected.map((id) => ({ id })),
      date,
      time,
      hp_field: hpField,
    };
    const outcome = normalizeInquiry(payload);
    if (!outcome.ok) {
      errorToast(text[ERROR_KEY[outcome.error] || "sendError"]);
      return;
    }
    setSending(true);
    try {
      await submitInquiry(payload);
      navigator.vibrate?.(100);
      navigate(thankYouPath(language));
    } catch (error) {
      errorToast(text[ERROR_KEY[error.code] || "sendError"]);
      setSending(false);
    }
  };

  const estimateText =
    quote.label || (quote.pending ? text.lengthFirst : text.estimateEmpty);

  return (
    <form
      id="linksModal"
      data-inquiry="guided"
      className={s.layout}
      onSubmit={onSubmit}
      noValidate
    >
      <div className={`${formStyles.formm} ${s.form}`}>
        <h2>{text.title}</h2>
        <p className={s.intro}>{text.intro}</p>

        <fieldset className={s.group}>
          <legend className={formStyles.label1}>{text.category}</legend>
          <div className={s.services}>
            {categories().map((item) => {
              const pressed = category === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`${formStyles.buttonMain} ${s.serviceBtn}${pressed ? ` ${s.pressed}` : ""}`}
                  aria-pressed={pressed}
                  onClick={() => setCategory(item.key)}
                >
                  <span className={s.name}>{t(language, item.title)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {category && (
          <fieldset className={s.group}>
            <legend className={formStyles.label1}>{text.service}</legend>
            <p className={s.hint}>{text.multi}</p>
            <div className={s.services}>
              {menu.length === 0 && (
                <p className={s.hint}>{text.emptyChoice}</p>
              )}
              {menu.map((item) => {
                const on = selected.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`${formStyles.buttonMain} ${s.serviceBtn} ${on ? s.pressed : ""}`}
                    aria-pressed={on}
                    onClick={() => toggle(item.id)}
                  >
                    <span className={s.name}>{item.name}</span>
                    <span className={s.price}>{item.priceText}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {needsLength && (
          <fieldset className={s.group}>
            <legend className={formStyles.label1}>{text.length}</legend>
            <div className={s.strip} data-strip="">
              {HAIR_LENGTHS.map((item) => (
                <ChipButton
                  key={item.id}
                  pressed={lengthId === item.id}
                  onClick={() => chooseLength(item.id)}
                >
                  {t(language, item.label)}
                </ChipButton>
              ))}
            </div>
            <p className={s.hint}>{text.lengthHint}</p>
            {!lengthId && <p className={s.hint}>{text.lengthFirst}</p>}
          </fieldset>
        )}

        <div className={formStyles.Forms}>
          <label className={formStyles.label1} htmlFor="inquiry-date">
            {text.date}
          </label>
          <input
            id="inquiry-date"
            type="date"
            name="preferred_date"
            min={today}
            max={maxDate}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          {dateIssue === "past" && (
            <p className={s.alert} role="alert">
              {text.pastError}
            </p>
          )}
          {dateIssue === "sunday" && (
            <p className={s.alert} role="alert">
              {text.sundayError}
            </p>
          )}
        </div>
        <div className={formStyles.Forms}>
          <label className={formStyles.label1} htmlFor="inquiry-time">
            {text.time}
          </label>
          <select
            id="inquiry-time"
            name="preferred_time"
            className={formStyles["input-select"]}
            value={time}
            disabled={!date || dateIssue !== "" || slots.length === 0}
            onChange={(event) => setTime(event.target.value)}
          >
            <option value="">{text.timePlaceholder}</option>
            {slots.map((slot) => (
              <option key={slot} value={slot}>
                {slot}
              </option>
            ))}
          </select>
          <p className={s.hint}>{text.hours}</p>
          {date && !dateIssue && slots.length === 0 && (
            <p className={s.alert} role="alert">
              {text.noSlots}
            </p>
          )}
        </div>

        <fieldset className={s.group}>
          <legend className={formStyles.label1}>{text.contactLanguage}</legend>
          <div className={s.strip} data-strip="">
            {CONTACT_LANGUAGES.map((item) => (
              <ChipButton
                key={item.id}
                pressed={contactLanguage === item.id}
                ariaLabel={item.name}
                onClick={() => {
                  contactTouched.current = true;
                  setContactLanguage(item.id);
                }}
              >
                {item.flag} {item.label}
              </ChipButton>
            ))}
          </div>
          <p className={s.hint}>{text.contactHint}</p>
        </fieldset>

        <div className={s.hp} aria-hidden="true">
          <label>
            Fax
            <input
              type="text"
              name="hp_field"
              tabIndex={-1}
              autoComplete="off"
              value={hpField}
              onChange={(event) => setHpField(event.target.value)}
            />
          </label>
        </div>
      </div>

      <aside className={s.checkout} aria-label={text.cart}>
        <div className={s.cart}>
          <p className={s.dockLabel}>{text.cart}</p>
          {quote.lines.length === 0 ? (
            <p className={s.hint}>{text.cartEmpty}</p>
          ) : (
            <div className={s.services}>
              {quote.lines.map((line) => (
                <button
                  key={line.id}
                  type="button"
                  className={`${formStyles.buttonMain} ${s.pick} ${s.pressed}`}
                  aria-pressed="true"
                  aria-label={`${text.remove}: ${line.name}`}
                  onClick={() => toggle(line.id)}
                >
                  <span className={s.name}>
                    {line.name}
                    {line.lengthLabel && !line.name.includes(line.lengthLabel)
                      ? ` · ${line.lengthLabel}`
                      : ""}
                  </span>
                  <span className={s.price}>{line.priceText}</span>
                </button>
              ))}
            </div>
          )}
          {needsLength && lengthText && (
            <p className={s.cartMeta}>
              <span>{text.length}</span>
              <span>{lengthText}</span>
            </p>
          )}
          <p className={s.dockLabel}>{text.estimate}</p>
          <p className={s.dockPrice} aria-live="polite">
            {estimateText}
          </p>
          {quote.open > 0 && <p className={s.dockNote}>{text.estimateOpen}</p>}
          {quote.pending > 0 && quote.label && (
            <p className={s.dockNote}>{text.lengthFirst}</p>
          )}
          {wishParts.length > 0 && (
            <p className={s.cartMeta}>
              <span>{date ? text.date : text.time}</span>
              <span>{wishParts.join(" · ")}</span>
            </p>
          )}
          <p className={s.dockNote}>{text.wish}</p>
        </div>

        <div className={`${s.drawer} ${contactOpen ? s.drawerOpen : ""}`}>
          <div className={s.drawerInner}>
            <div
              className={s.drawerFields}
              inert={contactOpen ? undefined : true}
            >
              <p className={s.hint}>{text.contactNeed}</p>
              {revealed.name && (
                <div
                  className={`${formStyles.Forms} ${issues.name ? s.missing : ""}`}
                >
                  <label className={formStyles.label1} htmlFor="inquiry-name">
                    {text.name}
                  </label>
                  <input
                    id="inquiry-name"
                    ref={nameRef}
                    type="text"
                    name="name"
                    autoComplete="name"
                    aria-invalid={issues.name || undefined}
                    aria-describedby={
                      issues.name ? "inquiry-name-hint" : undefined
                    }
                    value={name}
                    onChange={(event) => {
                      const value = event.target.value;
                      setName(value);
                      relaxIssues(value, email, phone);
                    }}
                  />
                  {issues.name && (
                    <p className={s.alert} id="inquiry-name-hint" role="alert">
                      {text.nameError}
                    </p>
                  )}
                </div>
              )}
              {revealed.email && (
                <div
                  className={`${formStyles.Forms} ${issues.email ? s.missing : ""}`}
                >
                  <label className={formStyles.label1} htmlFor="inquiry-email">
                    {text.email}
                  </label>
                  <input
                    id="inquiry-email"
                    ref={emailRef}
                    type="email"
                    name="email"
                    autoComplete="email"
                    inputMode="email"
                    aria-invalid={issues.email || undefined}
                    aria-describedby={
                      issues.email || issues.phone
                        ? "inquiry-contact-hint"
                        : undefined
                    }
                    value={email}
                    onChange={(event) => {
                      const value = event.target.value;
                      setEmail(value);
                      relaxIssues(name, value, phone);
                    }}
                  />
                </div>
              )}
              {revealed.phone && (
                <div
                  className={`${formStyles.Forms} ${issues.phone ? s.missing : ""}`}
                >
                  <label className={formStyles.label1} htmlFor="inquiry-phone">
                    {text.phone}
                  </label>
                  <input
                    id="inquiry-phone"
                    ref={phoneRef}
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    inputMode="tel"
                    aria-invalid={issues.phone || undefined}
                    aria-describedby={
                      issues.email || issues.phone
                        ? "inquiry-contact-hint"
                        : undefined
                    }
                    value={phone}
                    onChange={(event) => {
                      const value = event.target.value;
                      setPhone(value);
                      relaxIssues(name, email, value);
                    }}
                  />
                </div>
              )}
              {(issues.email || issues.phone) && (
                <p className={s.alert} id="inquiry-contact-hint" role="alert">
                  {text.contactError}
                </p>
              )}
            </div>
          </div>
        </div>

        <p className={s.hint}>{text.privacy}</p>
        <SubmitButton sending={sending} label={text.submit} className="" />
      </aside>
    </form>
  );
}

export default InquiryForm;

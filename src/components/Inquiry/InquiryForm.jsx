import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-hot-toast";
import { t } from "../../i18n";
import { thankYouPath } from "../../thankYouPath";
import { useMediaQuery } from "../../hooks/useMediaQuery";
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
  categoryUsesLength,
  isSunday,
  normalizeInquiry,
  offeringsFor,
  present,
  quoteSelection,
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

function InquiryForm({ language = "de", besideChat = false }) {
  const navigate = useNavigate();
  const text = t(language, copy);
  const isMobile = useMediaQuery("(max-width: 767px)");
  const rootRef = useRef(null);
  const [inView, setInView] = useState(true);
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

  const today = berlinNow().date;
  const maxDate = addDays(today, MAX_DAYS_AHEAD);
  const slots = useMemo(() => (date ? slotsForDate(date) : []), [date]);
  const menu = useMemo(
    () =>
      category
        ? offeringsFor(category, lengthId)
            .map((item) => present(item.id, lengthId, language))
            .filter((item) => item?.available)
        : [],
    [category, lengthId, language],
  );
  const quote = useMemo(
    () => quoteSelection(selected, lengthId, language),
    [selected, lengthId, language],
  );
  const needsLength =
    (category && categoryUsesLength(category)) ||
    selected.some((id) => present(id, lengthId, language)?.requiresLength);

  useEffect(() => {
    if (time && !slots.includes(time)) setTime("");
  }, [slots, time]);

  useEffect(() => {
    if (!contactTouched.current) {
      setContactLanguage(defaultContactLanguage(language));
    }
  }, [language]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !isMobile) return undefined;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const view = window.innerHeight;
      setInView(rect.top < view * 0.7 && rect.bottom > view * 0.78);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [isMobile]);

  const dateIssue = !date
    ? ""
    : date < today
      ? "past"
      : isSunday(date)
        ? "sunday"
        : "";
  const showPrice = selected.length > 0;

  const chooseLength = (id) => {
    setLengthId(id);
    setSelected((current) =>
      current.filter((key) => present(key, id, language)?.available),
    );
  };

  const toggle = (id) => {
    if (!selected.includes(id) && selected.length >= MAX_SERVICES) {
      errorToast(text.maxError);
      return;
    }
    setSelected((current) =>
      current.includes(id)
        ? current.filter((key) => key !== id)
        : [...current, id],
    );
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (sending) return;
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

  return (
    <div
      id="linksModal"
      ref={rootRef}
      data-inquiry="beta"
      className={`${s.layout} ${showPrice ? s.layoutPad : ""} ${showPrice && inView ? s.docking : ""}`}
    >
      <form
        id="betaInquiry"
        className={`${formStyles.formm} ${s.form}`}
        onSubmit={onSubmit}
        noValidate
      >
        <h2>{text.title}</h2>
        <p className={s.intro}>{text.intro}</p>

        <fieldset className={s.group}>
          <legend className={formStyles.label1}>{text.category}</legend>
          <div className={s.strip} data-strip="">
            {categories().map((item) => (
              <ChipButton
                key={item.key}
                pressed={category === item.key}
                onClick={() => setCategory(item.key)}
              >
                {t(language, item.title)}
              </ChipButton>
            ))}
          </div>
        </fieldset>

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

        {quote.lines.length > 0 && (
          <div className={s.picks}>
            <p className={formStyles.label1}>{text.selected}</p>
            {quote.lines.map((line) => (
              <button
                key={line.id}
                type="button"
                className={`${formStyles.buttonMain} ${s.pick}`}
                onClick={() => toggle(line.id)}
              >
                <span className={s.name}>
                  {line.name}
                  {line.lengthLabel && !line.name.includes(line.lengthLabel)
                    ? ` · ${line.lengthLabel}`
                    : ""}
                </span>
                <span className={s.price}>{text.remove}</span>
              </button>
            ))}
          </div>
        )}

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

        <div className={formStyles.Forms}>
          <label className={formStyles.label1} htmlFor="inquiry-name">
            {text.name}
          </label>
          <input
            id="inquiry-name"
            type="text"
            name="name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className={formStyles.Forms}>
          <label className={formStyles.label1} htmlFor="inquiry-email">
            {text.email}
          </label>
          <input
            id="inquiry-email"
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className={formStyles.Forms}>
          <label className={formStyles.label1} htmlFor="inquiry-phone">
            {text.phone}
          </label>
          <input
            id="inquiry-phone"
            type="tel"
            name="phone"
            autoComplete="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </div>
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

        <p className={s.hint}>{text.privacy}</p>

        <SubmitButton
          className={s.submitInForm}
          sending={sending}
          label={text.submit}
        />
      </form>

      <aside
        className={`${s.dock} ${showPrice ? s.dockLive : ""} ${inView ? s.dockIn : ""} ${besideChat ? s.besideChat : ""}`}
        aria-live="polite"
      >
        <p className={s.dockLabel}>{text.estimate}</p>
        <p className={s.dockPrice}>{quote.label || text.estimateEmpty}</p>
        {quote.open > 0 && <p className={s.dockNote}>{text.estimateOpen}</p>}
        {quote.pending > 0 && <p className={s.dockNote}>{text.lengthFirst}</p>}
        <p className={s.dockNote}>{text.wish}</p>
        <SubmitButton
          className={s.submitInDock}
          sending={sending}
          label={text.submit}
          form="betaInquiry"
        />
      </aside>
    </div>
  );
}

export default InquiryForm;

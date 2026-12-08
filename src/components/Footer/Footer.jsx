import s from "./Footer.module.css";
import pricesStyles from "../Prices/Prices.module.css";

const Footer = ({ publicBeta = false }) => {
  return (
    <footer className={s.footer}>
      <p>
        <span className={s.version}>
          {publicBeta ? "v1.1.0 · публичная бета" : "v1.1.0"}
        </span>
      </p>
      <div className={s.legal}>
        <a href="/dsgvo.html" className={pricesStyles.button}>
          Datenschutzerklärung
        </a>
        <a href="/impressum.html" className={pricesStyles.button}>
          Impressum
        </a>
      </div>
    </footer>
  );
};

export default Footer;

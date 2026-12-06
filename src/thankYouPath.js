export function thankYouPath(language) {
  return language === "de" ? "/thankyou" : `/${language}/thankyou`;
}

export function homePath(language) {
  return language === "de" ? "/" : `/${language}`;
}

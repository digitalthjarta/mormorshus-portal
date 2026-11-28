// Webben följer webbläsarens språk: svenska om det står först av sv/en, annars engelska.
// Texterna står parvis där de används: t("Värme", "Heating").
export type Lang = "sv" | "en";

function detect(): Lang {
  for (const l of navigator.languages ?? [navigator.language]) {
    const code = l.slice(0, 2).toLowerCase();
    if (code === "sv" || code === "en") return code;
  }
  return "en";
}

export const lang: Lang = detect();
export const locale = lang === "sv" ? "sv-SE" : "en-GB";
export const t = (sv: string, en: string) => (lang === "sv" ? sv : en);

document.documentElement.lang = lang;

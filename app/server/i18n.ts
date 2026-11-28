// Svenska och engelska. Svenska är grundspråket: saknas en översättning visas svenskan.
export const langs = ["sv", "en"] as const;
export type Lang = (typeof langs)[number];

// En text i portal.yaml: antingen en sträng (svenska) eller { sv: …, en: … }.
export type Text = Partial<Record<Lang, string>>;

const isLang = (s: unknown): s is Lang => langs.includes(s as Lang);

export function parseText(raw: unknown, where: string, fail: (msg: string) => never): Text {
  if (raw != null && typeof raw === "object" && !Array.isArray(raw)) {
    const t: Text = {};
    for (const [k, v] of Object.entries(raw)) {
      if (!isLang(k)) fail(`${where}: okänt språk ${k} (använd ${langs.join(" eller ")})`);
      t[k] = String(v);
    }
    if (!t.sv && !t.en) fail(`${where} är tom`);
    return t;
  }
  return { sv: String(raw) };
}

export const tr = (t: Text, lang: Lang): string => t[lang] ?? t.sv ?? t.en ?? "";

// ?lang=en går före webbläsarens Accept-Language. Annars svenska.
export function pickLang(query: string | undefined, acceptLanguage: string | undefined): Lang {
  if (isLang(query)) return query;
  for (const part of (acceptLanguage ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (isLang(code)) return code;
  }
  return "sv";
}

const messages = {
  badType: { sv: "Fel innehållstyp", en: "Wrong content type" },
  badOrigin: { sv: "Fel ursprung", en: "Wrong origin" },
  tooMany: { sv: "För många ändringar, vänta en stund", en: "Too many changes, please wait a moment" },
  unknownPreset: { sv: "Okänt läge", en: "Unknown mode" },
  unknownDevice: { sv: "Okänd enhet", en: "Unknown device" },
  noBroadband: { sv: "Bredband är inte konfigurerat", en: "Broadband is not configured" },
  noPage: { sv: "Sidan finns inte", en: "Page not found" },
  notFound: { sv: "Finns inte", en: "Not found" },
  missing: { sv: "saknas", en: "missing" },
} satisfies Record<string, Record<Lang, string>>;

export const msg = (key: keyof typeof messages, lang: Lang) => messages[key][lang];

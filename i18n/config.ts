/** Arayüz dilleri. Yeni dil: locales/<kod>.json ekle ve buraya yaz (RTL diller için RTL listesine de). */
export const LOCALES = ["tr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "tr";
export const LOCALE_COOKIE = "studyo_dil";
export const LOCALE_LABEL: Record<Locale, string> = { tr: "TR", en: "EN" };
/** Sağdan sola yazılan diller (ileride ar, fa) */
export const RTL = new Set<string>(["ar", "fa", "he", "ur"]);

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

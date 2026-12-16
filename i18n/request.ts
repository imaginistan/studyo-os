/**
 * Dil seçimi: adres yapısı değişmez; tercih "studyo_dil" çerezinde durur (tarayıcı başına).
 * Çerez yoksa varsayılan Türkçe. Çeviri eksikse Türkçe metne düşülür, sayfa asla bozulmaz.
 */
import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "./config";
import tr from "../locales/tr.json";

type Messages = Record<string, unknown>;

function deepMerge(base: Messages, over: Messages): Messages {
  const out: Messages = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = v && typeof v === "object" && b && typeof b === "object" ? deepMerge(b as Messages, v as Messages) : v;
  }
  return out;
}

export default getRequestConfig(async () => {
  const raw = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  const messages =
    locale === DEFAULT_LOCALE ? tr : deepMerge(tr as Messages, (await import(`../locales/${locale}.json`)).default as Messages);
  return { locale, messages, timeZone: "Europe/Istanbul" };
});

/**
 * Dayanışma bloğu (%0 komisyon): Okuma Odası'nın en altına sanatçının kendi destek bağlantıları
 * (Open Collective, Steady, Ko-fi, Stripe, Liberapay, Patreon, IBAN…) ve somut üretim hedefi eklenir.
 * Stüdyo OS aracılık etmez, para tutmaz, komisyon almaz: bağlantılar doğrudan sanatçıya gider.
 * Ayarlar proje başına data/destek.json içinde durur ("default" = tüm projeler için varsayılan).
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DATA_DIR } from "@/lib/paths";

export const SUPPORT_PLATFORMS = ["opencollective", "steady", "kofi", "stripe", "liberapay", "patreon", "paypal", "web"] as const;

export const SupportLink = z.object({
  platform: z.enum(SUPPORT_PLATFORMS),
  url: z
    .string()
    .trim()
    .max(400)
    .refine((v) => /^https:\/\/[^\s"'<>]+$/.test(v), "Destek bağlantısı https:// ile başlamalı"),
  label: z.string().trim().max(60).optional(),
});

export const SupportConfig = z.object({
  enabled: z.boolean().default(false),
  /** Örn. "Bu filmi birlikte bitirelim" */
  heading: z.string().trim().max(120).default(""),
  /** Somut üretim hedefi, örn. "Pilot bölümün seslendirmesi ve müziği" */
  goal: z.string().trim().max(400).default(""),
  /** İsteğe bağlı ilerleme: toplanan / hedef (aynı para birimiyle) */
  raised: z.number().min(0).max(1e9).optional(),
  target: z.number().min(0).max(1e9).optional(),
  currency: z.string().trim().max(8).default("€"),
  links: z.array(SupportLink).max(6).default([]),
  /** Havale bilgisi (isteğe bağlı) */
  iban: z
    .string()
    .trim()
    .max(42)
    .refine((v) => v === "" || /^[A-Z]{2}\d{2}[A-Z0-9 ]{8,36}$/i.test(v), "IBAN biçimi geçersiz")
    .default(""),
  holder: z.string().trim().max(80).default(""),
  note: z.string().trim().max(300).default(""),
});
export type SupportConfig = z.infer<typeof SupportConfig>;

const file = path.join(DATA_DIR, "destek.json");

function readAll(): Record<string, SupportConfig> {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, SupportConfig>;
  } catch {
    return {};
  }
}

export function getSupport(projectId: string): SupportConfig {
  const all = readAll();
  const raw = all[projectId] ?? all.default;
  const parsed = SupportConfig.safeParse(raw ?? {});
  return parsed.success ? parsed.data : SupportConfig.parse({});
}

export function saveSupport(projectId: string, cfg: SupportConfig, asDefault = false): SupportConfig {
  const all = readAll();
  all[projectId] = cfg;
  if (asDefault) all.default = cfg;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(all, null, 2) + "\n", "utf8");
  return cfg;
}

export const PLATFORM_LABEL: Record<(typeof SUPPORT_PLATFORMS)[number], string> = {
  opencollective: "Open Collective",
  steady: "Steady",
  kofi: "Ko-fi",
  stripe: "Stripe",
  liberapay: "Liberapay",
  patreon: "Patreon",
  paypal: "PayPal",
  web: "Web",
};

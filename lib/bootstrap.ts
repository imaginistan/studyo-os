/**
 * Sunucu açılışında bir kez çalışan başlatıcı: DB + migration + seed.
 * Hata olursa sunucu çökmez; durum panelde Türkçe mesajla gösterilir.
 */
import { seed, type SeedResult } from "./config/seed";

type BootState = { ok: true; result: SeedResult; at: string } | { ok: false; error: string; at: string };

const g = globalThis as unknown as { __studyoBoot?: BootState };

export function bootstrap(force = false): BootState {
  if (g.__studyoBoot && !force) return g.__studyoBoot;
  const at = new Date().toISOString();
  try {
    g.__studyoBoot = { ok: true, result: seed(), at };
  } catch (e) {
    g.__studyoBoot = { ok: false, error: (e as Error).message, at };
  }
  return g.__studyoBoot;
}

/**
 * Onaylı Hero sağlayıcısı seçimi: fal.ai ya da Higgsfield.
 * Ayarlar → Medya Motorları → "Hero sağlayıcısı": auto = Higgsfield bağlıysa o, değilse fal.ai.
 * Her ücretli üretim (hangi sağlayıcı olursa olsun) önce Onay Merkezi'ne düşer.
 */
import { envValue, readSettings } from "@/lib/llm/settings";
import { HIGGS_CLIP_SECONDS, HIGGS_CLIP_USD_PER_SEC, HIGGS_IMAGE_USD, higgsStatus, type HiggsVia } from "@/lib/media/higgsfield";

export type HeroId = "fal" | "higgsfield";

export interface HeroInfo {
  id: HeroId | null;
  /** "api" = dolar bakiyesi, "cli" = Higgsfield abonelik kredisi */
  via: HiggsVia | "api" | null;
  name: string;
  imageModel: string;
  clipModel: string;
  imageCost: string;
  clipCost: string;
  falConfigured: boolean;
  higgsfield: { apiKey: boolean; cli: boolean };
}

export const FAL_IMAGE_COST = "≈0,01 $";
export const FAL_CLIP_COST = "≈0,20 $ (5 sn, 768p)";

const gh = globalThis as unknown as { __studyoHero?: HeroInfo };

/** Son bilinen sağlayıcı (eşzamanlı onay özetleri için; araç listesi kurulurken zaten tazelenir). */
export function lastHero(): HeroInfo | null {
  return gh.__studyoHero ?? null;
}

export async function heroProvider(force = false): Promise<HeroInfo> {
  const h = await resolveHero(force);
  gh.__studyoHero = h;
  return h;
}

async function resolveHero(force: boolean): Promise<HeroInfo> {
  const pref = readSettings().heroProvider;
  const fal = Boolean(envValue("FAL_KEY"));
  const hs = await higgsStatus(force);
  const id: HeroId | null =
    pref === "fal" ? (fal ? "fal" : null) : pref === "higgsfield" ? (hs.via ? "higgsfield" : null) : hs.via ? "higgsfield" : fal ? "fal" : null;
  const base = { falConfigured: fal, higgsfield: { apiKey: hs.apiKey, cli: hs.cli } };
  if (id === "higgsfield") {
    const credits = hs.via === "cli";
    const clipUsd = (HIGGS_CLIP_USD_PER_SEC * HIGGS_CLIP_SECONDS).toFixed(2).replace(".", ",");
    return {
      ...base,
      id,
      via: hs.via,
      name: credits ? "Higgsfield (abonelik kredisi)" : "Higgsfield API",
      imageModel: "Soul V2",
      clipModel: "Kling 3.0 Turbo",
      imageCost: credits ? "≈0,12 Higgsfield kredisi" : `≈${HIGGS_IMAGE_USD.toFixed(4).replace(".", ",")} $`,
      clipCost: credits ? "≈7,5 Higgsfield kredisi (5 sn, 720p)" : `≈${clipUsd} $ (5 sn, 720p)`,
    };
  }
  if (id === "fal")
    return { ...base, id, via: "api", name: "fal.ai", imageModel: "FLUX.2 turbo", clipModel: "H3 Max Turbo", imageCost: FAL_IMAGE_COST, clipCost: FAL_CLIP_COST };
  return { ...base, id: null, via: null, name: "Hero sağlayıcısı yok", imageModel: "", clipModel: "", imageCost: "", clipCost: "" };
}

/** Defterde tutulacak dolar tutarı (abonelik kredisinde 0: dolar harcanmıyor). */
export function heroImageUsd(engine: string, via?: string | null): number {
  if (engine === "fal") return 0.008;
  if (engine === "higgsfield") return via === "cli" ? 0 : HIGGS_IMAGE_USD;
  return 0;
}

export function heroClipUsd(engine: string, seconds: number, via?: string | null): number {
  if (engine === "fal") return Math.round(seconds * 0.04 * 1000) / 1000;
  if (engine === "higgsfield") return via === "cli" ? 0 : Math.round(seconds * HIGGS_CLIP_USD_PER_SEC * 1000) / 1000;
  return 0;
}

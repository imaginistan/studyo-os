/**
 * Merkezi tema kaydı. Arayüzün TÜM renkleri, yazı tipleri ve 3D ışık/materyal paleti buradan gelir.
 * Yeni tema: theme/types.ts'deki StudioTheme tipini dolduran bir dosya ekle ve aşağıya kaydet.
 * Aktif tema .env.local içinde STUDYO_THEME=<id> ile seçilebilir (varsayılan: atolye).
 */
import { atolye } from "./atolye";
import type { StudioTheme } from "./types";

export const themes: Record<string, StudioTheme> = {
  [atolye.id]: atolye,
};

export function getTheme(id?: string | null): StudioTheme {
  return (id && themes[id]) || atolye;
}

/** Temayı :root CSS değişkenlerine çevirir (layout.tsx içinde <style> olarak basılır). */
export function themeToCss(t: StudioTheme): string {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(t.ui)) vars[`--ui-${kebab(k)}`] = v;
  for (const [k, v] of Object.entries(t.status)) vars[`--status-${kebab(k)}`] = v;
  for (const [k, v] of Object.entries(t.departments)) vars[`--dept-${kebab(k)}`] = v;
  for (const [k, v] of Object.entries(t.radius)) vars[`--radius-ui-${k}`] = v;
  vars["--font-ui-serif"] = t.fonts.serif;
  vars["--font-ui-sans"] = t.fonts.sans;
  vars["--font-ui-mono"] = t.fonts.mono;
  return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`;
}

function kebab(s: string) {
  return s.replace(/([a-z])([A-Z])/g, "$1-$2").replace(/_/g, "-").toLowerCase();
}

export type { StudioTheme, AgentStatus } from "./types";

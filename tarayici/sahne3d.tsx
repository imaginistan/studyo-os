/**
 * Tarayıcı atölyesinin 3D sahnesi. Ayrı bir kopya değildir: asıl uygulamadaki
 * components/studio-3d/Atolye3D bileşenini olduğu gibi kurar, app.js'e küçük bir arayüz verir.
 * tarayici/derle.mjs bunu app/sahne3d.js olarak paketler (stiller pakete gömülür).
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import Atolye3D from "@/components/studio-3d/Atolye3D";
import type { Agent, AgentStatus, Department } from "@/components/studio/types";
import { getTheme, themeToCss } from "@/theme";
import { rooms as odalarTr, activity as ugrasTr, studio as studyoTr } from "@/locales/tr.json";
import { rooms as odalarEn, activity as ugrasEn, studio as studyoEn } from "@/locales/en.json";
import stil from "sahne3d-stil";

type Dil = "tr" | "en";
type Ad = Record<Dil, string>;
interface Veri {
  departmanlar: { id: string; ad: Ad }[];
  ajanlar: { id: string; dept: string; tier: string; ad: Ad; rol: Ad; sistem: string }[];
}
interface Hal {
  dil: Dil;
  durumlar: Record<string, AgentStatus>;
  secili: string | null;
}
interface Secenek extends Hal {
  VERI: Veri;
  onSec: (ajanId: string) => void;
  onHata: (e: unknown) => void;
}

const MESAJ = {
  tr: { rooms: odalarTr, activity: ugrasTr, studio: studyoTr },
  en: { rooms: odalarEn, activity: ugrasEn, studio: studyoEn },
};
const tema = getTheme();

class Sigorta extends Component<{ onHata: (e: unknown) => void; children: ReactNode }, { dustu: boolean }> {
  state = { dustu: false };
  static getDerivedStateFromError() {
    return { dustu: true };
  }
  componentDidCatch(e: unknown) {
    // React ağacı kapanırken kökü sökmemek için bir tık sonra bildir
    setTimeout(() => this.props.onHata(e));
  }
  render() {
    return this.state.dustu ? null : this.props.children;
  }
}

function webglVar(): boolean {
  const c = document.createElement("canvas");
  const gl = c.getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!gl;
}

export function kur(kap: HTMLElement, { VERI, onSec, onHata, ...ilk }: Secenek) {
  if (!webglVar()) throw new Error("WebGL yok");
  if (!document.getElementById("sahne3d-stil")) {
    const el = document.createElement("style");
    el.id = "sahne3d-stil";
    el.textContent = themeToCss(tema) + stil;
    document.head.append(el);
  }

  // Diziler dile göre bir kez kurulur; her durum güncellemesinde sahne planı yeniden hesaplanmasın
  const listeler = (dil: Dil) => ({
    departments: VERI.departmanlar.map((d): Department => ({ id: d.id, name: d.ad[dil], floor: d.id === "council" ? 2 : 1 })),
    agents: VERI.ajanlar.map(
      (a): Agent => ({
        id: a.id,
        name: a.ad[dil],
        department: a.dept,
        roomId: a.dept,
        roleTitle: a.rol[dil],
        systemPrompt: "",
        modelTier: a.tier as Agent["modelTier"],
        modelId: null,
        allowedMcps: [],
        requiresApproval: false,
        isActive: true,
        source: "config",
      }),
    ),
  });
  const liste = { tr: listeler("tr"), en: listeler("en") };

  let kapandi = false;
  const kok = createRoot(kap);
  // Ekran kartı sürücüsü bağlamı düşürürse kara ekranda kalma
  const dustu = (e: Event) => {
    if (!kapandi) onHata(e);
  };
  kap.addEventListener("webglcontextlost", dustu, true);

  const guncelle = ({ dil, durumlar, secili }: Hal) =>
    kok.render(
      <Sigorta onHata={onHata}>
        <NextIntlClientProvider locale={dil} messages={MESAJ[dil]} timeZone="Europe/Istanbul">
          <Atolye3D transparentBg theme={tema} {...liste[dil]} statuses={durumlar} selectedAgentId={secili} onSelectAgent={(id) => id && onSec(id)} />
        </NextIntlClientProvider>
      </Sigorta>,
    );
  guncelle(ilk);

  return {
    guncelle,
    kaldir() {
      kapandi = true;
      kap.removeEventListener("webglcontextlost", dustu, true);
      kok.unmount();
    },
  };
}

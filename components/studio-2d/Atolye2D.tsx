"use client";

/**
 * 2D Hafif Mod — aynı atölyenin kuşbakışı kat planı (WebGL gerektirmez).
 * 3D ile aynı yerleşimi (planStudio) ve aynı tema paletini kullanır.
 */
import { useMemo } from "react";
import type { StudioTheme, AgentStatus } from "@/theme/types";
import { planStudio } from "@/components/studio/layout";
import { shortRoomName, type Agent, type Department } from "@/components/studio/types";
import { useActivityLabel } from "@/components/studio/useActivity";
import { useTranslations } from "next-intl";
import { RoomTag } from "@/components/studio/RoomTag";

interface Props {
  /** Arkada bir atmosfer katmanı varsa zemin şeffaf olur */
  transparentBg?: boolean;
  theme: StudioTheme;
  departments: Department[];
  agents: Agent[];
  statuses: Record<string, AgentStatus>;
  selectedAgentId: string | null;
  onSelectAgent: (id: string | null) => void;
  /** Atölye Odağı: öne alınan odalar */
  focusRooms?: string[];
  /** Karşılama kartı önizlemesi: lambaları parlayacak, kameranın odaklanacağı odalar */
  highlight?: string[] | null;
  highlightLift?: boolean;
}

function initials(name: string) {
  return name
    .replace(/\(.*?\)/g, "")
    .split(/[\s&]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toLocaleUpperCase("tr-TR"))
    .join("");
}

export default function Atolye2D({ transparentBg, theme, departments, agents, statuses, selectedAgentId, onSelectAgent, focusRooms, highlight }: Props) {
  const activityLabel = useActivityLabel();
  const t = useTranslations("studio");
  const focusKey = (focusRooms ?? []).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => planStudio(departments, agents, focusRooms ?? []), [departments, agents, focusKey]);
  const pad = 0.8;
  const minX = -plan.totalW / 2 - pad;
  const minZ = plan.centerZ - plan.totalD / 2 - pad;
  const W = plan.totalW + pad * 2;
  const D = plan.totalD + pad * 2;
  const px = (x: number) => `${((x - minX) / W) * 100}%`;
  const pz = (z: number) => `${((z - minZ) / D) * 100}%`;
  const pw = (w: number) => `${(w / W) * 100}%`;
  const pd = (d: number) => `${(d / D) * 100}%`;

  return (
    <div
      className={`${transparentBg ? "" : "texture-linen "}relative flex h-full items-center justify-center overflow-auto px-6 pb-16 pt-16`}
      style={{ background: transparentBg ? "transparent" : `radial-gradient(ellipse at 15% 20%, ${theme.scene.sun.color}22, transparent 55%), ${theme.scene.background}` }}
      onClick={() => onSelectAgent(null)}
    >
      <div className="flex w-full flex-col items-center gap-3">
      <MuralHeading theme={theme} />
      <div
        className="texture-wood relative w-full max-w-[min(100%,calc((100dvh-13rem)*var(--ar)))] rounded-lg shadow-2xl shadow-black/50"
        style={
          {
            aspectRatio: `${W} / ${D}`,
            "--ar": W / D,
            // Loft: beton zemin, tuğla çerçeve (üst ve sol duvar kalın)
            background: `radial-gradient(ellipse at 30% 30%, #ffffff10, transparent 60%), ${theme.scene.materials.concrete ?? "#6e655a"}`,
            borderStyle: "solid",
            borderColor: theme.scene.materials.brick ?? "#8e4a33",
            borderWidth: "14px 6px 6px 14px",
          } as React.CSSProperties
        }
      >
        {/* Pencereden düşen ışık */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-l-md"
          style={{ background: `linear-gradient(100deg, ${theme.scene.sun.color}30, transparent 70%)` }}
        />
        {/* Avlu: ağaç ve yuvarlak ortak masa */}
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-full"
          style={{
            left: px(plan.atrium.x - plan.atrium.r),
            top: pz(plan.atrium.z - plan.atrium.r),
            width: pw(plan.atrium.r * 2),
            height: pd(plan.atrium.r * 2),
            background: `radial-gradient(circle, ${theme.scene.materials.foliage ?? theme.scene.materials.plant} 0 22%, ${theme.scene.materials.deskTop} 23% 52%, ${theme.scene.materials.rug}88 53% 100%)`,
            boxShadow: "inset 0 0 0 2px #00000033",
          }}
        >
          <span className="absolute inset-x-0 bottom-1 text-center font-serif text-[11px] text-paper/80">Ortak masa</span>
        </div>
        {plan.corners.map((c, i) => (
          <div
            key={i}
            aria-hidden
            className="pointer-events-none absolute flex items-end justify-center rounded-md pb-2 font-serif text-[11px] text-paper/70"
            style={{
              left: px(c.x - c.w / 2 + 0.6),
              top: pz(c.z - c.d / 2 + 0.6),
              width: pw(c.w - 1.2),
              height: pd(c.d - 1.2),
              background: c.kind === "lounge" ? `${theme.ui.sage}30` : "#00000030",
              border: "1px dashed #ffffff22",
            }}
          >
            {c.kind === "lounge" ? t("lounge") : t("prodCorner")}
          </div>
        ))}
        {plan.rooms.map((room) => {
          const color = theme.departments[room.dept.id] ?? theme.ui.accent;
          return (
            <section
              key={room.dept.id}
              aria-label={room.dept.name}
              className={`absolute rounded-md transition-[box-shadow,filter] duration-500 ${highlight?.includes(room.dept.id) ? "z-10" : ""}`}
              style={{
                filter: highlight?.length && !highlight.includes(room.dept.id) ? "brightness(.7)" : undefined,
                left: px(room.x - room.w / 2 + 0.15),
                top: pz(room.z - room.d / 2 + 0.15),
                width: pw(room.w - 0.3),
                height: pd(room.d - 0.3),
                background: room.upper ? `${theme.scene.materials.mezzanine}` : `${color}33`,
                border: room.upper ? `2px solid ${theme.scene.materials.steel ?? "#26231f"}` : `1px solid ${color}55`,
                borderRadius: room.upper ? 6 : room.dept.id.length % 2 === 0 ? "45% / 40%" : 10,
                boxShadow: highlight?.includes(room.dept.id)
                  ? `0 0 0 2px ${theme.scene.lamp.color}, 0 0 36px ${theme.scene.lamp.color}aa, inset 0 0 40px ${theme.scene.lamp.color}55`
                  : room.upper
                    ? "0 10px 24px rgb(0 0 0 / .35)"
                    : undefined,
              }}
            >
              <RoomTag dept={room.dept} upper={room.upper} size="sm" className="absolute left-2 top-1 z-30" />
            </section>
          );
        })}

        {plan.rooms.flatMap((room) =>
          room.desks.map((d) => {
            const status = statuses[d.agent.id] ?? "idle";
            const selected = selectedAgentId === d.agent.id;
            const color = theme.departments[d.agent.department] ?? theme.ui.accent;
            return (
              <button
                key={d.agent.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectAgent(d.agent.id);
                }}
                title={`${d.agent.name} — ${activityLabel(d.agent.department, status)}`}
                aria-pressed={selected}
                className="group absolute z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
                style={{ left: px(d.x), top: pz(d.z - 0.35) }}
              >
                {/* masa lambasının sıcak ışığı: ajan düşünürken/yazarken yanar */}
                <span
                  aria-hidden
                  className={`pointer-events-none absolute left-1/2 top-0 -z-10 size-20 -translate-x-1/2 -translate-y-1/3 rounded-full transition-opacity duration-700 ${
                    status === "working" ? "opacity-100" : status === "thinking" ? "opacity-75" : status === "idle" ? "opacity-0" : "opacity-40"
                  } ${status === "working" ? "animate-nefes" : ""}`}
                  style={{ background: `radial-gradient(circle, ${theme.scene.lamp.color}66 0%, ${theme.scene.lamp.color}22 40%, transparent 70%)` }}
                />
                {/* canlı uğraş baloncuğu */}
                {status !== "idle" && (
                  <span
                    className="balon absolute bottom-full mb-1.5 whitespace-nowrap rounded-md bg-panel/95 px-1.5 py-0.5 text-[10px] text-ink shadow-md shadow-black/40"
                  >
                    <span className={status === "working" ? "italic text-ochre" : "text-ink-muted"}>{activityLabel(d.agent.department, status)}</span>
                  </span>
                )}
                {/* masa */}
                <span
                  className="block h-[0.9rem] w-[3.2rem] rounded-[2px] shadow-md shadow-black/30"
                  style={{ background: theme.scene.materials.deskTop, border: `1px solid ${theme.scene.materials.desk}` }}
                />
                {/* ajan */}
                <span
                  className={`relative -mt-1 flex size-8 items-center justify-center rounded-full text-[11px] font-semibold text-accent-ink transition-transform group-hover:scale-110 ${
                    selected ? "ring-2 ring-offset-2" : ""
                  }`}
                  style={
                    {
                      background: color,
                      "--tw-ring-color": theme.ui.accent,
                      "--tw-ring-offset-color": theme.scene.materials.floor,
                    } as React.CSSProperties
                  }
                >
                  {initials(d.agent.name)}
                  <span
                    className={`absolute -right-0.5 -top-0.5 size-2.5 rounded-full border border-black/30 ${
                      status === "thinking" || status === "working" ? "animate-nefes" : ""
                    }`}
                    style={{ background: theme.status[status] }}
                  />
                </span>
                <span
                  className={`mt-0.5 max-w-24 truncate rounded-sm px-1 text-[10.5px] leading-tight ${
                    selected ? "bg-paper text-paper-ink" : "bg-black/35 text-ink"
                  }`}
                >
                  {d.agent.name}
                </span>
              </button>
            );
          }),
        )}
      </div>
      </div>
    </div>
  );
}

/** Konsey duvarındaki "HAYAL GÜCÜ İKTİDARA" yazısının 2D karşılığı: ceviz levha üzerinde pirinç editoryal başlık. */
function MuralHeading({ theme }: { theme: StudioTheme }) {
  const t = useTranslations("studio");
  const brick = theme.scene.materials.brick ?? "#8e4a33";
  return (
    <div
      role="heading"
      aria-level={2}
      className="relative rounded-sm px-[clamp(1rem,4vw,2.5rem)] py-[clamp(.4rem,1vw,.7rem)] shadow-lg shadow-black/40"
      style={{
        // tuğla duvar
        background: `repeating-linear-gradient(0deg, ${brick} 0 14px, #b5a28966 14px 16px), ${brick}`,
      }}
    >
      <span
        className="block -rotate-1 whitespace-nowrap text-center uppercase leading-none"
        style={{
          fontFamily: '"Arial Black", "Archivo Black", "DejaVu Sans", Impact, sans-serif',
          fontWeight: 900,
          letterSpacing: "0.02em",
          fontSize: "clamp(1.1rem, 3vw, 2.3rem)",
          color: "#fff0cf",
          WebkitTextStroke: "1.5px #1a1210",
          textShadow: "3px 3px 0 #c8322a, 5px 5px 0 #7e1a16, 0 0 18px rgb(200 50 42 / .6)",
        }}
      >
        {t("mural")}
      </span>
    </div>
  );
}

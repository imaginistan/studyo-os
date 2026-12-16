"use client";

/**
 * Telefonda 2D sade atölye: her oda tek ekran, masalar durumlarıyla kart kart.
 * Odalar arasında alttaki sekmelerle ya da yana kaydırarak geçilir (scroll-snap).
 * Senaryo odasının başında Yazı Odası kartı durur: senaryo telefondan tek dokunuşla açılır.
 */
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import type { StudioTheme } from "@/theme/types";
import { useActivityLabel } from "./useActivity";
import type { Agent, AgentStatus, Department } from "./types";

export const MOBILE_ROOMS = [
  { id: "konsey", depts: ["council"] },
  { id: "senaryo", depts: ["writers"] },
  { id: "gorsel", depts: ["visuals"] },
  { id: "ses", depts: ["audio_post"] },
  { id: "yayin", depts: ["magazine"] },
  { id: "yapim", depts: ["production", "service"] },
] as const;
export type MobileRoomId = (typeof MOBILE_ROOMS)[number]["id"];

const initials = (name: string) =>
  name
    .replace(/\(.*?\)/g, "")
    .split(/[\s&/·-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toLocaleUpperCase("tr"))
    .join("");

const roomName = (d: Department | undefined) => (d?.name ?? "").replace(/^(\d+\. Oda|Üst Kat):\s*/, "");

export default function MobileRooms({
  room,
  onRoom,
  theme,
  agents,
  departments,
  statuses,
  unread,
  onOpenAgent,
  onAssign,
  onOpenWriting,
}: {
  room: MobileRoomId;
  onRoom: (r: MobileRoomId) => void;
  theme: StudioTheme;
  agents: Agent[];
  departments: Department[];
  statuses: Record<string, AgentStatus>;
  unread: number;
  onOpenAgent: (id: string) => void;
  onAssign: (agentId: string | null) => void;
  onOpenWriting: () => void;
}) {
  const t = useTranslations("mobileRooms");
  const activity = useActivityLabel();
  const scroller = useRef<HTMLDivElement>(null);
  const idx = MOBILE_ROOMS.findIndex((r) => r.id === room);

  // Sekmeyle seçilen odaya kaydır (sekme, kaydırma durunca konumdan okunur; ara konumlar sekmeyi oynatmaz)
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const want = idx * el.clientWidth;
    if (Math.abs(el.scrollLeft - want) > 4) {
      el.scrollTo({ left: want, behavior: "smooth" });
    }
  }, [idx]);

  // Parmakla kaydırınca, kaydırma durduğunda sekme de değişsin
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => {
      const r = MOBILE_ROOMS[Math.round(el.scrollLeft / el.clientWidth)];
      if (r && r.id !== room) onRoom(r.id);
    }, 140);
  };

  const current = MOBILE_ROOMS[idx] ?? MOBILE_ROOMS[0];
  const lead = agents.find((a) => (current.depts as readonly string[]).includes(a.department));

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div
      ref={scroller}
      onScroll={onScroll}
      className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {MOBILE_ROOMS.map((r, i) => {
        const list = agents.filter((a) => (r.depts as readonly string[]).includes(a.department));
        const busy = list.filter((a) => {
          const s = statuses[a.id];
          return s === "thinking" || s === "working";
        }).length;
        const color = theme.departments[r.depts[0]] ?? theme.ui.accent;
        const next = MOBILE_ROOMS[i + 1] ?? MOBILE_ROOMS[0];
        return (
          <section key={r.id} aria-label={t(`tab.${r.id}`)} className="relative flex w-full shrink-0 snap-center flex-col overflow-y-auto px-3 pb-24 pt-3">
            <div className="texture-wood rounded-xl border border-line bg-panel p-4 shadow-lg shadow-black/40">
              <h2 className="font-serif text-2xl leading-tight">{r.depts.map((d) => roomName(departments.find((x) => x.id === d))).join(" · ")}</h2>
              <p className="mt-0.5 text-xs text-ink-muted">{t("deskCount", { n: list.length, k: busy })}</p>

              {r.id === "senaryo" && (
                <button
                  onClick={onOpenWriting}
                  className="mt-3 flex w-full items-center gap-3 rounded-lg border border-ochre/50 bg-paper px-3 py-3 text-left text-paper-ink shadow-sm"
                >
                  <svg viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 20h4L19 9l-4-4L4 16z" />
                    <path d="m13.5 6.5 4 4" />
                  </svg>
                  <span className="min-w-0">
                    <span className="block font-serif text-base">{t("writingRoom")}</span>
                    <span className="block text-xs opacity-70">{t("writingRoomHint")}</span>
                  </span>
                </button>
              )}

              <ul className="mt-3 grid grid-cols-2 gap-2.5">
                {list.map((a) => {
                  const s = statuses[a.id] ?? "idle";
                  const c = theme.departments[a.department] ?? color;
                  return (
                    <li key={a.id}>
                      <button
                        onClick={() => onOpenAgent(a.id)}
                        className="relative flex h-full min-h-[118px] w-full flex-col justify-end rounded-lg border border-[#c9a27a]/15 p-2.5 pt-9 text-left shadow-md shadow-black/40 active:scale-[0.98]"
                        style={{ background: "linear-gradient(180deg, rgba(122,86,56,.55), rgba(74,52,34,.7))" }}
                      >
                        <span
                          className="absolute left-2.5 top-2.5 flex size-8 items-center justify-center rounded-full border-2 text-[11px] font-semibold text-ink"
                          style={{ borderColor: c, background: `${c}33` }}
                        >
                          {initials(a.name)}
                        </span>
                        <span
                          className={`absolute right-2 top-3 max-w-[60%] truncate rounded-full bg-black/35 px-2 py-0.5 text-[10px] ${
                            s === "working" || s === "thinking" ? "text-ochre" : "text-ink-muted"
                          }`}
                        >
                          <span
                            className={`mr-1 inline-block size-1.5 rounded-full align-middle ${s === "working" || s === "thinking" ? "animate-nefes" : ""}`}
                            style={{ background: theme.status[s] }}
                          />
                          {activity(a.department, s)}
                        </span>
                        <span className="block text-[13px] leading-snug text-ink">{a.name}</span>
                        <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-ink-muted">{a.roleTitle}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <p className="mt-4 border-t border-line pt-3 font-serif text-sm italic text-ink">
                “{t(`quote.${r.id}`)}” <span className="not-italic text-xs text-ochre">· {t("councilNote")}</span>
              </p>
            </div>
            <button onClick={() => onRoom(next.id)} className="mt-3 self-start px-1 text-xs text-ochre">
              ← {t("swipeTo", { room: t(`tab.${next.id}`) })}
            </button>

          </section>
        );
      })}
    </div>
      <button
        onClick={() => onAssign(lead?.id ?? null)}
        className="absolute bottom-4 right-4 z-20 flex items-center gap-1.5 rounded-full bg-accent px-5 py-3 text-sm font-medium text-accent-ink shadow-xl shadow-black/50"
      >
        + {t("assign")}
        {unread > 0 && <span className="ml-1 rounded-full bg-black/25 px-1.5 text-[10px] tabular-nums">{unread > 9 ? "9+" : unread}</span>}
      </button>
    </div>
  );
}

/** Odalar arası alt sekmeler */
export function RoomNav({ room, onRoom, busyRooms }: { room: MobileRoomId; onRoom: (r: MobileRoomId) => void; busyRooms: Set<string> }) {
  const t = useTranslations("mobileRooms");
  return (
    <nav className="alt-guvenli texture-wood relative z-30 shrink-0 border-t border-line bg-panel" aria-label={t("navAria")}>
      <ul className="grid grid-cols-6">
        {MOBILE_ROOMS.map((r) => {
          const on = r.id === room;
          return (
            <li key={r.id}>
              <button
                onClick={() => onRoom(r.id)}
                aria-current={on ? "page" : undefined}
                className={`relative flex h-14 w-full flex-col items-center justify-center gap-1 text-[10.5px] ${on ? "text-ink" : "text-ink-muted"}`}
              >
                <span className={`size-[18px] rounded-[5px] border-[1.5px] ${on ? "border-accent bg-accent" : "border-current"}`} />
                {t(`tab.${r.id}`)}
                {busyRooms.has(r.id) && !on && <span className="animate-nefes absolute right-3 top-2 size-1.5 rounded-full bg-ochre" />}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

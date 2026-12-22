/**
 * Canlı olay yolu (tek süreç, bellek içi). /api/events SSE uç noktası buradan yayın yapar.
 * Ajan canlı durumları da burada tutulur: idle | thinking | working | waiting_approval | done.
 */
import { EventEmitter } from "node:events";
import type { AgentStatus } from "@/theme/types";

export type StudioEvent =
  | { type: "message"; projectId: string; message: unknown }
  /** Akan yanıtın yeni parçası (canlı yazım) */
  | { type: "message_delta"; projectId: string; messageId: string; delta: string }
  /** Mesajın son hali (akış bitti, düzeltildi ya da karar kartı çözüldü) */
  | { type: "message_update"; projectId: string; message: unknown }
  | { type: "message_removed"; projectId: string; messageId: string }
  | { type: "media_changed" }
  /** Onaylanan / kilitlenen eser: mühür animasyonu */
  | { type: "sealed"; projectId?: string; title: string; agentId?: string | null }
  | { type: "journal_changed" }
  | { type: "agent_status"; agentId: string; status: AgentStatus; projectId?: string }
  | { type: "approvals_changed" }
  | { type: "agents_changed" }
  | { type: "principles_changed"; agentId: string }
  | { type: "projects_changed" }
  /** Belgesel Masası: iddia, malzeme, kurgu ya da adım durumu değişti */
  | { type: "documentary"; projectId: string }
  | { type: "focus_changed"; focus: string }
  /** Ortak Yazı Odası: sahne, kilit, beat panosu, katkı ya da süreklilik değişti */
  | { type: "writers_room"; projectId: string; what: "scene" | "lock" | "beats" | "contrib" | "continuity" | "config"; key?: string; by?: string };

type Store = {
  bus: EventEmitter;
  status: Map<string, AgentStatus>;
  /** Ajanın şu an hangi projede çalıştığı (Durdur / Sıfırla için) */
  where: Map<string, string>;
  /** Projede süren işlerin iptal anahtarları */
  runs: Map<string, Set<AbortController>>;
  /** Projede en son ne zaman "Durdur"a basıldı */
  stoppedAt?: Map<string, number>;
};
const g = globalThis as unknown as { __studyoEvents?: Store };

function store(): Store {
  if (!g.__studyoEvents) {
    const bus = new EventEmitter();
    bus.setMaxListeners(100);
    g.__studyoEvents = { bus, status: new Map(), where: new Map(), runs: new Map() };
  }
  const st = g.__studyoEvents;
  // Sıcak yeniden yüklemede eski biçimdeki depo yükseltilir
  st.where ??= new Map();
  st.runs ??= new Map();
  return st;
}

export function emit(e: StudioEvent): void {
  store().bus.emit("event", e);
}

export function subscribe(fn: (e: StudioEvent) => void): () => void {
  const { bus } = store();
  bus.on("event", fn);
  return () => bus.off("event", fn);
}

export function setAgentStatus(agentId: string, status: AgentStatus, projectId?: string): void {
  const s = store().status;
  const w = store().where;
  if (status === "idle") {
    s.delete(agentId);
    w.delete(agentId);
  } else {
    s.set(agentId, status);
    if (projectId) w.set(agentId, projectId);
  }
  emit({ type: "agent_status", agentId, status, projectId });
}

export function agentStatuses(): Record<string, AgentStatus> {
  return Object.fromEntries(store().status);
}

/** Bu projede boşta olmayan ajanlar. */
export function busyAgents(projectId?: string): string[] {
  const { status, where } = store();
  return [...status.keys()].filter((id) => !projectId || where.get(id) === projectId || !where.has(id));
}

/** Projedeki (ya da hiçbir projeye bağlı olmayan) bütün ajanları boşa döndürür. */
export function releaseAgents(projectId?: string): string[] {
  const ids = busyAgents(projectId);
  for (const id of ids) setAgentStatus(id, "idle", projectId);
  return ids;
}

/** Süren bir işi iptal edilebilir olarak kaydeder; iş bitince dönen fonksiyonu çağır. */
export function trackRun(projectId: string, ctrl: AbortController): () => void {
  const { runs } = store();
  if (!runs.has(projectId)) runs.set(projectId, new Set());
  runs.get(projectId)!.add(ctrl);
  return () => runs.get(projectId)?.delete(ctrl);
}

export function isStopped(projectId: string, since: number): boolean {
  return (store().stoppedAt?.get(projectId) ?? 0) > since;
}

/** Projedeki bütün süren model akışlarını keser. Kaç iş kesildiğini döndürür. */
export function abortProject(projectId: string): number {
  const st = store();
  st.stoppedAt ??= new Map();
  st.stoppedAt.set(projectId, Date.now());
  const set = st.runs.get(projectId);
  const n = set?.size ?? 0;
  set?.forEach((c) => c.abort(new StopError()));
  st.runs.delete(projectId);
  return n;
}

export class StopError extends Error {
  constructor() {
    super("Kurucu durdurdu.");
    this.name = "StopError";
  }
}

export function agentStatusesFor(projectId: string): Record<string, AgentStatus> {
  const { status, where } = store();
  return Object.fromEntries([...status].filter(([id]) => where.get(id) === projectId));
}

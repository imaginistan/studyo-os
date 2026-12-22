import type { AgentStatus } from "@/theme/types";
import type { McpSummary } from "@/lib/studio/summary";

export type { AgentStatus, McpSummary };

export type ModelTier = "tier_auteur" | "tier_balanced" | "tier_fast";
export type ProjectType = "film" | "animation" | "documentary" | "short_social" | "magazine";
export type Mode = "AUTEUR" | "YAYIN";

export interface Department {
  id: string;
  name: string;
  floor: number;
}

export interface Agent {
  id: string;
  name: string;
  department: string;
  roomId: string;
  roleTitle: string;
  systemPrompt: string;
  modelTier: ModelTier;
  modelId: string | null;
  allowedMcps: string[];
  requiresApproval: boolean;
  isActive: boolean;
  source: "config" | "user";
}

export interface Project {
  id: string;
  title: string;
  type: ProjectType;
  mode: Mode;
  status: string;
  createdAt: string;
}

export interface Message {
  id: string;
  projectId: string;
  senderType: "user" | "agent" | "system";
  senderId: string | null;
  targetAgentId: string | null;
  content: string;
  attachmentsJson?: MessageAttachments | null;
  createdAt: string;
}

export interface MessageAttachments {
  streaming?: boolean;
  model?: string;
  taskId?: string | null;
  approvalId?: string;
  version?: number;
  plan?: { ajan: string; baslik: string }[];
  kind?:
    | "gatekeeper"
    | "seal"
    | "no_provider"
    | "error"
    | "service"
    | "report"
    | "image"
    | "audio"
    | "video"
    | "plan"
    | "plan_pending"
    | "mutations"
    | "main_draft"
    | "principle"
    | "edited"
    | "reader_notes";
  /** Diyalektik akış (Auteur): bu mesaj hangi aşama */
  stage?: "tez" | "antitez" | "sentez";
  /** Antitezde masaya sürülen yaratıcı kısıt kartı */
  card?: { no: number; kart: string } | null;
  /** Hayal Gücünü Zorla: 3 mutasyon kartı */
  options?: MutationOption[];
  chosen?: MutationKey | null;
  title?: string;
  mutation?: MutationKey;
  /** Çekim planı kartı */
  planId?: string;
  shot?: ShotPlanBrief;
  /** Görsel mesajı */
  imageId?: string;
  /** Ses / müzik / video mesajı */
  mediaId?: string;
  mediaKind?: "voice" | "music" | "video" | "scene" | "film";
  subtitles?: boolean;
  prompt?: string;
  pending?: boolean;
  engine?: string;
  revision?: number;
  resolved?: "lock" | "continue" | "retry" | null;
  /** Yerel model sırasında kaçıncı */
  queued?: number;
  /** İlk deneme başarısız, yeniden deneniyor */
  retrying?: boolean;
  /** Ücretli modelde bu yanıtın tahmini maliyeti (dolar) */
  costUsd?: number;
  /** Teknik Servis: ücretsiz motor başarısızsa aynı işi onaylı fal.ai ile deneme */
  heroRetry?: { kind: "image" | "video"; prompt: string; imageId?: string; cost?: string; provider?: string };
  /** Teknik Servis: yeniden denenecek görev */
  retryTaskId?: string | null;
  tried?: string[];
  by?: "approval" | "gatekeeper";
}

export type MutationKey = "minimal" | "surreal" | "ciplak";
export interface MutationOption {
  key: MutationKey;
  label: string;
  summary: string;
  content: string;
}

export interface AgentPrinciple {
  id: string;
  agentId: string;
  principle: string;
  source: "approved" | "edited" | "revision" | "rejected" | "mutation" | "reader" | "manual";
  taskTitle: string | null;
  evidence: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface Journal {
  preferences: number;
  target: number;
  sealed: number;
  lessons: number;
  revisions: number;
  tasksDone: number;
  recent: { title: string; agent: string; sealedAt: string | null; versions: number }[];
}

export interface ApprovalRow {
  approval: {
    id: string;
    taskId: string | null;
    agentId: string | null;
    title: string;
    summary: string | null;
    status: "pending" | "approved" | "revision_requested" | "rejected";
    createdAt: string;
  };
  agentName: string | null;
  taskTitle: string | null;
  projectId: string | null;
}

export interface LibraryDoc {
  id: string;
  title: string;
  sourcePath: string | null;
  mimeType: string | null;
  agentId: string | null;
  createdAt: string;
}

export const TIER_INFO: Record<ModelTier, { label: string; hint: string }> = {
  tier_auteur: { label: "Derin", hint: "Yönetmen, senarist, felsefe — en derin modeller" },
  tier_balanced: { label: "Dengeli", hint: "Sanat yönetimi, editörlük — hız ve derinlik dengesi" },
  tier_fast: { label: "Hızlı", hint: "Özet, dosyalama, kontrol — ucuz ve çevik" },
};

export const PROJECT_TYPES: Record<ProjectType, string> = {
  film: "Film",
  animation: "Animasyon",
  documentary: "Belgesel",
  short_social: "Kısa format (Reels/TikTok)",
  magazine: "Dergi sayısı",
};

export const STATUS_LABEL: Record<AgentStatus, string> = {
  idle: "Masada",
  thinking: "Düşünüyor",
  working: "Çalışıyor",
  waiting_approval: "Onay bekliyor",
  done: "Bitirdi",
};

/** Odaya göre canlı uğraş baloncukları — masada ne olduğunu sezdirir. */
export const ACTIVITY: Record<string, string> = {
  council: "Fikir tartılıyor…",
  writers: "Senaryo işleniyor…",
  visuals: "Işık şeması çiziliyor…",
  magazine: "Metin dizgiye hazırlanıyor…",
  audio_post: "Ses dokusu örülüyor…",
  production: "Çekim planı çıkarılıyor…",
  service: "Bağlantılar denetleniyor…",
};

export function activityLabel(department: string, status: AgentStatus): string {
  if (status === "working") return ACTIVITY[department] ?? "Çalışıyor…";
  if (status === "thinking") return "Düşünceye dalmış…";
  if (status === "waiting_approval") return "Onayını bekliyor";
  if (status === "done") return "Teslim etti";
  return "Masada";
}

/** Kısa oda adı: "2. Oda: Animasyon, Görsel…" → "Animasyon, Görsel…" */
export function shortRoomName(name: string): string {
  return name.replace(/^(Üst Kat|\d+\. Oda):\s*/u, "");
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body instanceof FormData ? init?.headers : { "Content-Type": "application/json", ...init?.headers },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `İstek başarısız (${res.status})`);
  return data as T;
}

export interface ShotPlanBrief {
  id: string;
  title: string;
  totalSec: number;
  aspect: string;
  status: "taslak" | "onayda" | "üretiliyor" | "hazır" | "hata";
  route: "hero" | "free";
  estimate: string;
  filmId: string | null;
  error: string | null;
  log: string[];
  voiceover: { text: string; startSec: number }[];
  endCard: { brand: string; tagline: string; durSec: number };
  scenes: { n: number; title: string; startSec: number; durSec: number; shot: string; image: string; clip: string; imageId: string | null; clipId: string | null }[];
}

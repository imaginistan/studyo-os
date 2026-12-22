"use client";

/**
 * Sağ panel — canlı sohbet akışı.
 * Varsayılan muhatap Baş Yönetmen; @kısa_ad yazarak ya da atölyede bir masaya tıklayarak muhatap değişir.
 */
import { useTranslations } from "next-intl";
import { nextStepsFor } from "./nextSteps";
import { useLocale } from "next-intl";
import { useActivityLabel } from "@/components/studio/useActivity";
import { useEffect, useMemo, useRef, useState } from "react";
import type { StudioTheme } from "@/theme/types";
import { api, shortRoomName, type Agent, type AgentStatus, type Department, type Message, type Project, type ShotPlanBrief } from "@/components/studio/types";
import { MutateButton, MutationCards } from "./Mutations";
import Markdown from "./Markdown";
import { WaxSeal } from "@/components/atelier/Seal";

const DEFAULT_AGENT = "director";

interface Props {
  theme: StudioTheme;
  project: Project | null;
  agents: Agent[];
  departments: Department[];
  statuses: Record<string, AgentStatus>;
  selectedAgentId: string | null;
  onSelectAgent: (id: string | null) => void;
  onOpenAgent: (id: string) => void;
  onOpenSettings: () => void;
  onOpenApprovals: () => void;
  /** Mobilde panel tam genişlik */
  mobile?: boolean;
}

/** Türkçe karakterleri sadeleştirerek arama (ş→s, ı→i …). */
function fold(s: string) {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

type HeroBrief = { id: string; via: string | null; name: string; imageModel: string; clipModel: string; imageCost: string; clipCost: string };

function timeLabelOf(iso: string, locale = "tr") {
  return new Date(iso).toLocaleTimeString(locale === "en" ? "en-GB" : "tr-TR", { hour: "2-digit", minute: "2-digit" });
}

export default function ChatPanel(p: Props) {
  const t = useTranslations("chat");
  const activityLabel = useActivityLabel();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [hero, setHero] = useState<HeroBrief | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Onaylı Hero sağlayıcısı (Higgsfield / fal.ai): düğme etiketleri ve tahmini ücret için
  useEffect(() => {
    fetch("/api/media/hero", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((h: HeroBrief | null) => setHero(h?.id ? h : null))
      .catch(() => setHero(null));
  }, [p.project?.id]);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const byId = useMemo(() => new Map(p.agents.map((a) => [a.id, a])), [p.agents]);
  const deptName = (id: string) => shortRoomName(p.departments.find((d) => d.id === id)?.name ?? id);

  // Yazılan metindeki @etiket → seçili masa → Baş Yönetmen
  const textMention = useMemo(() => {
    for (const m of text.matchAll(/@([a-z0-9_]+)/g)) if (byId.has(m[1])) return m[1];
    return null;
  }, [text, byId]);
  const targetId = textMention ?? (p.selectedAgentId && byId.has(p.selectedAgentId) ? p.selectedAgentId : DEFAULT_AGENT);
  const target = byId.get(targetId);

  // Proje değişince geçmişi yükle
  useEffect(() => {
    if (!p.project) return setMessages([]);
    let cancelled = false;
    setLoading(true);
    setError(null);
    api<{ messages: Message[] }>(`/api/projects/${p.project.id}/messages`)
      .then((d) => !cancelled && setMessages(d.messages))
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [p.project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Canlı mesajlar
  useEffect(() => {
    const on = (ev: Event) => {
      const e = (ev as CustomEvent).detail;
      if (e?.projectId !== p.project?.id) return;
      if (e.type === "message") {
        setMessages((xs) => (xs.some((x) => x.id === e.message.id) ? xs : [...xs, e.message]));
      } else if (e.type === "message_delta") {
        setMessages((xs) => xs.map((x) => (x.id === e.messageId ? { ...x, content: x.content + e.delta } : x)));
      } else if (e.type === "message_removed") {
        setMessages((xs) => xs.filter((x) => x.id !== e.messageId));
      } else if (e.type === "message_update") {
        setMessages((xs) => (xs.some((x) => x.id === e.message.id) ? xs.map((x) => (x.id === e.message.id ? e.message : x)) : [...xs, e.message]));
      }
    };
    window.addEventListener("studyo:event", on);
    return () => window.removeEventListener("studyo:event", on);
  }, [p.project?.id]);

  // Yeni mesajda en alta kay; akış sürerken kullanıcı yukarıda okuyorsa rahatsız etme
  const lastLen = messages.at(-1)?.content.length ?? 0;
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);
  useEffect(() => {
    const el = listRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [lastLen]);

  const makeMedia = async (messageId: string, kind: BlockKind, index: number, hero = false) => {
    setError(null);
    try {
      await api(`/api/media/uret`, { method: "POST", body: JSON.stringify({ projectId: p.project?.id, messageId, index, kind, hero }) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Serbest medya isteği (görselden klip, fal.ai ile yeniden deneme) */
  const makeRaw = async (payload: { kind: "image" | "video"; prompt?: string; imageId?: string; hero?: boolean }) => {
    setError(null);
    try {
      await api(`/api/media/uret`, { method: "POST", body: JSON.stringify({ projectId: p.project?.id, ...payload }) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const retry = async (taskId: string, messageId: string) => {
    setError(null);
    try {
      await api(`/api/tasks/${taskId}/retry`, { method: "POST", body: JSON.stringify({ messageId }) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const decideGatekeeper = async (taskId: string, choice: "lock" | "continue") => {
    setError(null);
    try {
      await api(`/api/tasks/${taskId}/gatekeeper`, { method: "POST", body: JSON.stringify({ choice }) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Masaya tıklanınca yazma alanına odaklan
  useEffect(() => {
    if (p.selectedAgentId) inputRef.current?.focus();
  }, [p.selectedAgentId]);

  const suggestions = useMemo(() => {
    if (!mention) return [];
    const q = fold(mention.query);
    return p.agents.filter((a) => fold(a.id).includes(q) || fold(a.name).includes(q) || fold(a.roleTitle).includes(q)).slice(0, 7);
  }, [mention, p.agents]);

  const updateMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const m = before.match(/(^|\s)@([\p{L}\p{N}_]*)$/u);
    if (m) {
      setMention({ start: caret - m[2].length - 1, query: m[2] });
      setMentionIndex(0);
    } else setMention(null);
  };

  const pickMention = (a: Agent) => {
    if (!mention) return;
    const caret = inputRef.current?.selectionStart ?? text.length;
    const next = `${text.slice(0, mention.start)}@${a.id} ${text.slice(caret)}`;
    setText(next);
    setMention(null);
    requestAnimationFrame(() => {
      const pos = mention.start + a.id.length + 2;
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(pos, pos);
    });
  };

  const send = async (preset?: { content: string; agentId?: string }) => {
    const content = preset ? (preset.agentId ? `@${preset.agentId} ${preset.content}` : preset.content) : text;
    if (!p.project || !content.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const d = await api<{ message: Message }>(`/api/projects/${p.project.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ content, targetAgentId: preset ? preset.agentId : (p.selectedAgentId ?? undefined) }),
      });
      setMessages((xs) => (xs.some((x) => x.id === d.message.id) ? xs : [...xs, d.message]));
      if (preset) return;
      setText("");
      setMention(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention && suggestions.length) {
      if (e.key === "ArrowDown") return e.preventDefault(), setMentionIndex((i) => (i + 1) % suggestions.length);
      if (e.key === "ArrowUp") return e.preventDefault(), setMentionIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
      if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), pickMention(suggestions[mentionIndex]);
      if (e.key === "Escape") return setMention(null);
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const status = target ? (p.statuses[target.id] ?? "idle") : "idle";
  const tColor = target ? (p.theme.departments[target.department] ?? p.theme.ui.accent) : p.theme.ui.accent;

  return (
    <aside
      className={`flex shrink-0 flex-col bg-panel ${p.mobile ? "min-h-0 w-full flex-1" : "w-[340px] border-l border-line lg:w-[400px] xl:w-[440px]"}`}
      aria-label={t("aria")}
    >
      {/* Muhatap */}
      <div className="border-b border-line px-4 py-3">
        <p className="text-[11px] uppercase tracking-[0.18em] text-ink-muted">{t("addressee")}</p>
        {target && (
          <div className="mt-1 flex items-start gap-3">
            <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: tColor }} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-serif text-lg leading-tight">{target.name}</p>
              <p className="truncate text-xs text-ink-muted">
                {target.roleTitle} · {deptName(target.department)}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                <span
                  className={`size-1.5 rounded-full ${status === "thinking" || status === "working" ? "animate-nefes" : ""}`}
                  style={{ background: p.theme.status[status] }}
                />
                <span className={status === "working" ? "italic text-ochre" : ""}>{activityLabel(target.department, status)}</span>
                {textMention && <span className="text-ochre">{t("byMention")}</span>}
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              <button
                onClick={() => p.onOpenAgent(target.id)}
                className="rounded-md px-2 py-1 text-xs text-ink-muted hover:bg-panel-raised hover:text-ink"
                title={t("openInStudio")}
              >
                {t("edit")}
              </button>
              {p.selectedAgentId && (
                <button
                  onClick={() => p.onSelectAgent(null)}
                  className="rounded-md px-2 py-1 text-xs text-ink-muted hover:bg-panel-raised hover:text-ink"
                  title={t("backToDirector")}
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Akış */}
      <div ref={listRef} className="texture-linen min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {!p.project && <Empty>{t("noProject")}</Empty>}
        {p.project && loading && <Empty>{t("opening")}</Empty>}
        {p.project && !loading && messages.length === 0 && (
          <Empty>
            <span className="block font-serif text-base text-ink">{t("emptyTitle")}</span>
            {t.rich("emptyHint", { code: (c) => <code className="text-ochre">{c}</code> })}
          </Empty>
        )}
        {messages.map((m) => (
          <MessageItem
            key={m.id}
            m={m}
            byId={byId}
            theme={p.theme}
            onGatekeeper={decideGatekeeper}
            onOpenSettings={p.onOpenSettings}
            onOpenApprovals={p.onOpenApprovals}
            onRetry={retry}
            onMake={makeMedia}
            onRaw={makeRaw}
            hero={hero}
          />
        ))}
        {(() => {
          const last = messages[messages.length - 1];
          const busy = p.agents.some((a) => (p.statuses[a.id] ?? "idle") === "thinking" || (p.statuses[a.id] ?? "idle") === "working");
          const steps = last && !busy && !sending ? nextStepsFor(last, byId) : [];
          if (!steps.length) return null;
          return (
            <div className="ml-1 rounded-lg border border-dashed border-ochre/40 bg-panel/60 px-3 py-2.5">
              <p className="mb-1.5 text-[11px] uppercase tracking-[0.16em] text-ochre">{t("nextStep")}</p>
              <div className="flex flex-wrap gap-1.5">
                {steps.map((s) => {
                  const who = s.agentId ? byId.get(s.agentId) : null;
                  return (
                    <button
                      key={s.label}
                      onClick={() => send({ content: s.prompt, agentId: s.agentId })}
                      title={s.prompt}
                      className="rounded-md border border-line bg-panel-raised/70 px-2.5 py-1.5 text-left text-[13px] leading-tight text-ink transition-colors hover:border-ochre/70 hover:bg-panel-raised"
                    >
                      → {t.has(`steps.${s.label}`) ? t(`steps.${s.label}`) : s.label}
                      {who && <span className="block text-[11px] text-ink-muted">{who.name}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      {p.project && <ActivityBar projectId={p.project.id} agents={p.agents} statuses={p.statuses} theme={p.theme} />}

      {/* Yazma alanı */}
      <div className="relative border-t border-line p-3">
        {mention && suggestions.length > 0 && (
          <ul
            role="listbox"
            className="absolute inset-x-3 bottom-full mb-2 overflow-hidden rounded-lg border border-line bg-panel shadow-2xl shadow-black/50"
          >
            {suggestions.map((a, i) => (
              <li key={a.id} role="option" aria-selected={i === mentionIndex}>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickMention(a);
                  }}
                  onMouseEnter={() => setMentionIndex(i)}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${i === mentionIndex ? "bg-panel-raised" : ""}`}
                >
                  <span className="size-2 rounded-full" style={{ background: p.theme.departments[a.department] }} />
                  <span className="truncate">{a.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-ink-muted">@{a.id}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="rounded-lg border border-line bg-bg focus-within:border-ochre">
          <textarea
            ref={inputRef}
            value={text}
            disabled={!p.project}
            rows={p.mobile ? 2 : 3}
            onChange={(e) => {
              setText(e.target.value);
              updateMention(e.target.value, e.target.selectionStart);
            }}
            onKeyDown={onKeyDown}
            onClick={(e) => updateMention(text, e.currentTarget.selectionStart)}
            placeholder={target ? t("placeholder", { name: target.name }) : t("placeholderBare")}
            className="block w-full resize-none bg-transparent px-3 py-2.5 text-[15px] text-ink outline-none placeholder:text-ink-muted/70"
          />
          <div className="flex items-center justify-between px-3 pb-2">
            <span className="text-[11px] text-ink-muted">{p.mobile ? t("mobileHint") : t("keysHint")}</span>
            <button
              onClick={() => send()}
              disabled={!p.project || !text.trim() || sending}
              className="rounded-md bg-accent px-3 py-1 text-sm text-accent-ink disabled:opacity-40"
            >
              {sending ? t("sending") : t("send")}
            </button>
          </div>
        </div>
        {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      </div>
    </aside>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto mt-10 max-w-72 text-center text-sm leading-relaxed text-ink-muted">{children}</div>;
}

function MessageItem({
  m,
  byId,
  theme,
  onGatekeeper,
  onOpenSettings,
  onOpenApprovals,
  onRetry,
  onMake,
  onRaw,
  hero,
}: {
  m: Message;
  byId: Map<string, Agent>;
  theme: StudioTheme;
  onGatekeeper: (taskId: string, choice: "lock" | "continue") => void;
  onOpenSettings: () => void;
  onOpenApprovals: () => void;
  onRetry: (taskId: string, messageId: string) => void;
  onMake: (messageId: string, kind: BlockKind, index: number, hero?: boolean) => void;
  onRaw: (payload: { kind: "image" | "video"; prompt?: string; imageId?: string; hero?: boolean }) => void;
  hero: HeroBrief | null;
}) {
  const t = useTranslations("chat");
  const locale = useLocale();
  const activityLabel = useActivityLabel();
  const timeLabel = (iso: string) => timeLabelOf(iso, locale);
  const att = m.attachmentsJson ?? {};
  if (m.senderType === "user") {
    const to = m.targetAgentId ? byId.get(m.targetAgentId) : null;
    return (
      <div className="ml-8 flex flex-col items-end">
        <div className="rounded-lg rounded-br-sm bg-paper px-3 py-2 text-[15px] leading-relaxed whitespace-pre-wrap text-paper-ink shadow-sm">
          {m.content}
        </div>
        <span className="mt-1 text-[11px] text-ink-muted">
          {to ? `→ ${to.name}` : ""} · {timeLabel(m.createdAt)}
        </span>
      </div>
    );
  }
  const a = m.senderId ? byId.get(m.senderId) : null;

  if (att.kind === "seal") {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-paper/95 px-3 py-2 text-paper-ink shadow-sm">
        <WaxSeal size={42} />
        <div className="min-w-0 text-sm leading-snug [&_strong]:text-paper-ink">
          <Markdown text={m.content} />
          <p className="mt-0.5 text-[11px] opacity-60">
            {att.by === "gatekeeper" ? t("lockedByProducer") : t("approvedInCenter")} · {timeLabel(m.createdAt)}
          </p>
        </div>
      </div>
    );
  }

  if (m.senderType === "system") {
    return (
      <div className="flex items-start gap-2 px-2 text-xs italic leading-relaxed text-ink-muted">
        <span className={`mt-1 size-1.5 shrink-0 rounded-full ${att.kind === "error" || att.kind === "no_provider" ? "bg-danger" : "bg-ochre"}`} />
        <span>
          {m.content} <span className="not-italic opacity-70">· {timeLabel(m.createdAt)}</span>
          {att.kind === "no_provider" && (
            <button onClick={onOpenSettings} className="ml-1.5 rounded-md border border-line px-2 py-0.5 not-italic text-ink hover:bg-panel-raised">
              {t("openSettings")}
            </button>
          )}
        </span>
      </div>
    );
  }

  const color = a ? (theme.departments[a.department] ?? theme.ui.accent) : theme.ui.accent;
  const streaming = !!att.streaming;
  return (
    <div className="mr-6">
      <p className="mb-1 flex items-center gap-1.5 text-xs text-ink-muted">
        <span className="size-2 rounded-full" style={{ background: color }} />
        <span className="font-serif text-sm text-ink">{a?.name ?? m.senderId}</span> · {timeLabel(m.createdAt)}
        {att.version && att.version > 1 && <span className="text-ochre">· v{att.version}</span>}
        {att.stage && <StageBadge stage={att.stage} />}
        {att.kind === "main_draft" && <span className="rounded-sm border border-ochre/60 px-1.5 text-[10px] uppercase tracking-wider text-ochre">{t("mainDraft")}</span>}
      </p>
      <div
        className="rounded-lg rounded-tl-sm bg-panel-raised px-3 py-2 text-[15px] leading-relaxed break-words"
        style={{ borderLeft: `3px solid ${color}` }}
      >
        {att.stage === "antitez" && att.card && !streaming && (
          <div className="mb-2 rotate-[-0.6deg] rounded-sm bg-paper px-3 py-2 text-paper-ink shadow-md">
            <p className="font-hand text-[16px] leading-none text-[#a8432c]">{t("constraintCard", { no: att.card.no })}</p>
            <p className="mt-1 font-serif text-[14px] leading-snug">{att.card.kart}</p>
          </div>
        )}
        {att.kind === "mutations" && att.options?.length ? (
          <MutationCards messageId={m.id} title={att.title} options={att.options} chosen={att.chosen ?? null} />
        ) : att.kind === "plan_pending" ? (
          <Waiting since={m.createdAt} label={t("planPending")} local={false} />
        ) : att.kind === "plan" && att.shot ? (
          <PlanCard plan={att.shot} onOpenApprovals={onOpenApprovals} />
        ) : att.kind === "image" ? (
          att.imageId ? (
            <figure className="space-y-1.5">
              <a href={`/api/media/${att.imageId}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/media/${att.imageId}`} alt={att.prompt ?? t("generatedImage")} className="w-full rounded-md" loading="lazy" />
              </a>
              <figcaption className="text-xs leading-snug text-ink-muted">
                {att.prompt} <span className="opacity-70">· {att.model}</span>
              </figcaption>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  onClick={() => onRaw({ kind: "video", imageId: att.imageId })}
                  className="rounded-md border border-line px-2.5 py-1 text-xs hover:bg-panel"
                  title={t("toClipFreeHint")}
                >
                  {t("toClipFree")}
                </button>
                {hero && (
                  <button
                    onClick={() => onRaw({ kind: "video", imageId: att.imageId, hero: true })}
                    className="rounded-md border border-ochre/60 px-2.5 py-1 text-xs hover:bg-panel"
                    title={t("toClipHeroHint", { name: hero.name, model: hero.clipModel })}
                  >
                    {t("toClipHero", { name: hero.name.replace(/ \(.*\)$/, ""), cost: hero.clipCost.replace(/ \(.*\)$/, "") })}
                  </button>
                )}
              </div>
            </figure>
          ) : (
            <Waiting since={m.createdAt} label={att.engine === "comfyui" ? t("imageLocal") : t("imageMaking")} local={false} />
          )
        ) : att.kind === "audio" || att.kind === "video" ? (
          att.mediaId ? (
            <figure className="space-y-1.5">
              {att.kind === "audio" ? (
                <audio controls preload="metadata" src={`/api/media/${att.mediaId}`} className="w-full" />
              ) : (
                <video controls preload="metadata" src={`/api/media/${att.mediaId}`} className="w-full rounded-md bg-black" />
              )}
              <figcaption className="text-xs leading-snug text-ink-muted">
                <Markdown text={m.content} />
                <span className="opacity-70">{att.model}</span> ·{" "}
                <a className="underline hover:text-ink" href={`/api/media/${att.mediaId}?indir=1`}>
                  {t("download")}
                </a>
                {att.subtitles && (
                  <>
                    {" · "}
                    <a className="underline hover:text-ink" href={`/api/media/${att.mediaId}?altyazi=1&indir=1`}>
                      {t("subtitles")}
                    </a>
                  </>
                )}
              </figcaption>
            </figure>
          ) : (
            <Waiting since={m.createdAt} label={t(`wait.${att.mediaKind ?? "voice"}`)} local={false} />
          )
        ) : m.content ? (
          <div className={streaming ? "akis-imleci" : ""}>
            {streaming ? (
              <span className="whitespace-pre-wrap">{m.content}</span>
            ) : (
              <>
                <Markdown text={stripBlocks(m.content)} />
                {productionBlocks(m.content).map((b) => (
                  <div key={`${b.kind}-${b.index}`} className="mt-2.5 rounded-md border border-dashed border-ochre/50 bg-black/15 px-2.5 py-2">
                    <p className="text-[11px] uppercase tracking-wider text-ochre">{t(`block.${b.kind}.label`)}</p>
                    <p className="mt-0.5 whitespace-pre-wrap font-mono text-xs leading-relaxed text-ink-muted">{blockPreview(b.kind, b.text)}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        onClick={() => onMake(m.id, b.kind, b.index)}
                        className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink hover:brightness-110"
                      >
                        {t(`block.${b.kind}.button`)}
                      </button>
                      {(b.kind === "image" || b.kind === "video") && (
                        <button
                          onClick={() => onMake(m.id, b.kind, b.index, true)}
                          title={hero ? t("heroHint", { name: hero.name, cost: b.kind === "image" ? hero.imageCost : hero.clipCost }) : t("heroMissing")}
                          className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-muted hover:text-ink"
                        >
                          {t("heroButton")}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        ) : (
          <Waiting since={m.createdAt} label={a ? activityLabel(a.department, "working") : t("writing")} queued={att.queued} retrying={att.retrying} local={/^Ollama/.test(att.model ?? "")} />
        )}

        {(att.kind === "service" || att.kind === "no_provider") && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
            {att.resolved === "retry" ? (
              <p className="text-xs italic text-ink-muted">{t("retried")}</p>
            ) : (
              <>
                {att.heroRetry && (
                  <button
                    onClick={() => onRaw({ kind: att.heroRetry!.kind, prompt: att.heroRetry!.prompt, imageId: att.heroRetry!.imageId, hero: true })}
                    className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink hover:brightness-110"
                  >
                    {t("heroRetry", { provider: (att.heroRetry.provider ?? "Hero API").replace(/ \(.*\)$/, ""), cost: att.heroRetry.cost ?? t("paid") })}
                  </button>
                )}
                {att.retryTaskId && (
                  <button
                    onClick={() => onRetry(att.retryTaskId!, m.id)}
                    className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink hover:brightness-110"
                  >
                    {t("retry")}
                  </button>
                )}
                <button onClick={onOpenSettings} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-panel">
                  {t("openSettings")}
                </button>
              </>
            )}
          </div>
        )}

        {att.kind === "gatekeeper" && att.taskId && (
          <div className="mt-3 border-t border-line pt-2.5">
            {att.resolved ? (
              <p className="text-xs italic text-ink-muted">
                {att.resolved === "lock" ? t("locked") : t("continued")}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => onGatekeeper(att.taskId!, "lock")}
                  className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink hover:brightness-110"
                >
                  {t("lockMove")}
                </button>
                <button
                  onClick={() => onGatekeeper(att.taskId!, "continue")}
                  className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-panel"
                >
                  {t("goDeeper")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-muted/80">
        {att.model && <span>{att.model}</span>}
        {att.costUsd != null && <span title={t("costHint")}>≈{att.costUsd < 0.01 ? att.costUsd.toFixed(4) : att.costUsd.toFixed(3)} $</span>}
        {att.approvalId && !streaming && (
          <button onClick={onOpenApprovals} className="text-ochre hover:underline">
            {t("toApprovals")}
          </button>
        )}
        {mutable(m, att) && (
          <span className="ml-auto">
            <MutateButton messageId={m.id} compact />
          </span>
        )}
      </div>
    </div>
  );
}

/** Yanıt beklenirken: sıra, geçen süre ve yerel modelde sabır notu. */
const STEP_MARK: Record<string, string> = { bekliyor: "○", "üretiliyor": "◐", "hazır": "●", hata: "✕" };

/** Kilitli çekim planı: sahne sırası, süreler, dış ses ve "Tek tıkla üret". */
function PlanCard({ plan, onOpenApprovals }: { plan: ShotPlanBrief; onOpenApprovals: () => void }) {
  const t = useTranslations("chat");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/plan/${plan.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "run" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? t("startFailed"));
      if (j.queuedForApproval) onOpenApprovals();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const canRun = plan.status === "taslak" || plan.status === "hata";
  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-serif text-base text-ink">{t("shotPlan", { title: plan.title })}</p>
        <span className="shrink-0 text-xs text-ink-muted">
          {plan.totalSec} {t("sec")} · {plan.aspect} · {t.has(`planStatus.${plan.status}`) ? t(`planStatus.${plan.status}`) : plan.status}
        </span>
      </div>
      <ol className="space-y-1.5">
        {plan.scenes.map((s) => (
          <li key={s.n} className="flex gap-2 rounded-md bg-panel px-2 py-1.5 text-sm leading-snug">
            {s.imageId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/media/${s.imageId}`} alt={s.title} className="h-12 w-20 shrink-0 rounded object-cover" loading="lazy" />
            ) : (
              <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded bg-panel-raised text-xs text-ink-muted">{t("scene", { n: s.n })}</span>
            )}
            <span className="min-w-0">
              <span className="text-ink">
                {s.n}. {s.title}
              </span>{" "}
              <span className="text-xs text-ink-muted">
                {s.startSec}-{s.startSec + s.durSec} {t("sec")} · {t("frame")} {STEP_MARK[s.image] ?? "○"}
                {plan.route === "hero" ? ` · ${t("clip")} ${STEP_MARK[s.clip] ?? "○"}` : ""}
              </span>
              <span className="block text-xs text-ink-muted">{s.shot}</span>
            </span>
          </li>
        ))}
      </ol>
      {plan.voiceover.length > 0 && (
        <p className="text-xs text-ink-muted">
          {t("voiceover")} {plan.voiceover.map((v) => `${v.startSec} ${t("sec")} "${v.text}"`).join(" · ")}
        </p>
      )}
      {(plan.endCard.brand || plan.endCard.tagline) && (
        <p className="text-xs text-ink-muted">{t("endCard")} {[plan.endCard.brand, plan.endCard.tagline].filter(Boolean).join(" · ")}</p>
      )}
      {plan.filmId && <video controls preload="metadata" src={`/api/media/${plan.filmId}`} className="w-full rounded-md bg-black" />}
      {plan.status === "üretiliyor" && plan.log.length > 0 && <p className="text-xs italic text-ink-muted">{plan.log[plan.log.length - 1]}</p>}
      {plan.error && <p className="text-xs text-danger">{plan.error}</p>}
      {err && <p className="text-xs text-danger">{err}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {canRun && (
          <button onClick={run} disabled={busy} className="rounded-md border border-ochre/70 bg-ochre/15 px-3 py-1.5 text-sm text-ink hover:bg-ochre/25 disabled:opacity-50">
            {plan.status === "hata" ? t("resume") : t("oneClick")} <span className="text-xs text-ink-muted">({plan.estimate}{plan.route === "hero" ? t("withApproval") : ""})</span>
          </button>
        )}
        {plan.status === "onayda" && (
          <button onClick={onOpenApprovals} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-panel">
            {t("openApprovals")}
          </button>
        )}
        {plan.filmId && (
          <a className="text-xs underline hover:text-ink" href={`/api/media/${plan.filmId}?indir=1`}>
            {t("downloadAnimatic")}
          </a>
        )}
      </div>
    </div>
  );
}

/** Çalışan her ajan için canlı satır (ne yapıyor, kaç saniyedir) + Durdur / Sıfırla. */
function ActivityBar({ projectId, agents, statuses, theme }: { projectId: string; agents: Agent[]; statuses: Record<string, AgentStatus>; theme: StudioTheme }) {
  const since = useRef(new Map<string, { status: AgentStatus; at: number }>());
  const t = useTranslations("chat");
  const activityLabel = useActivityLabel();
  const [nowMs, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<"stop" | "reset" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const active = agents.filter((a) => {
    const s = statuses[a.id];
    return s === "thinking" || s === "working" || s === "waiting_approval";
  });
  for (const a of active) {
    const s = statuses[a.id];
    const prev = since.current.get(a.id);
    if (!prev || prev.status !== s) since.current.set(a.id, { status: s, at: Date.now() });
  }
  for (const id of [...since.current.keys()]) if (!active.some((a) => a.id === id)) since.current.delete(id);
  const running = active.some((a) => statuses[a.id] !== "waiting_approval");
  useEffect(() => {
    if (!active.length) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [active.length]);
  const call = async (reset: boolean) => {
    if (reset && !confirm(t("resetConfirm"))) return;
    setBusy(reset ? "reset" : "stop");
    setNote(null);
    try {
      const r = await fetch(`/api/projects/${projectId}/stop`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reset }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? t("stopFailed"));
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!active.length && !note) {
    return (
      <div className="flex justify-end border-t border-line px-4 py-1">
        <button onClick={() => call(true)} disabled={!!busy} className="text-[11px] text-ink-muted hover:text-ink disabled:opacity-50" title={t("resetHint")}>
          {busy ? t("resetting") : t("reset")}
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-1 border-t border-line bg-panel-raised/60 px-4 py-2" aria-live="polite">
      {active.map((a) => {
        const s = statuses[a.id];
        const sec = Math.max(0, Math.floor((nowMs - (since.current.get(a.id)?.at ?? nowMs)) / 1000));
        return (
          <p key={a.id} className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span className={`size-1.5 shrink-0 rounded-full ${s === "waiting_approval" ? "" : "animate-nefes"}`} style={{ background: theme.status[s] }} />
            <span className="truncate text-ink">{a.name}</span>
            <span className={`truncate ${s === "working" ? "italic text-ochre" : ""}`}>{activityLabel(a.department, s)}</span>
            {s !== "waiting_approval" && <span className="ml-auto shrink-0 tabular-nums">{sec} {t("sec")}</span>}
          </p>
        );
      })}
      {note && <p className="text-xs text-danger">{note}</p>}
      <div className="flex justify-end gap-2 pt-0.5">
        {running && (
          <button onClick={() => call(false)} disabled={!!busy} className="rounded-md border border-danger/60 px-2.5 py-0.5 text-xs text-ink hover:bg-panel disabled:opacity-50">
            {busy === "stop" ? t("stopping") : t("stop")}
          </button>
        )}
        <button onClick={() => call(true)} disabled={!!busy} className="rounded-md border border-line px-2.5 py-0.5 text-xs text-ink-muted hover:bg-panel hover:text-ink disabled:opacity-50">
          {busy === "reset" ? t("resetting") : t("reset")}
        </button>
      </div>
    </div>
  );
}

function Waiting({ since, label, queued, retrying, local }: { since: string; label: string; queued?: number; retrying?: boolean; local: boolean }) {
  const [nowMs, setNow] = useState(() => Date.now());
  const t = useTranslations("chat");
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, []);
  const sec = Math.max(0, Math.floor((nowMs - new Date(since).getTime()) / 1000));
  const clock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  const text = queued ? t("queued", { n: queued }) : retrying ? t("reconnecting") : label;
  return (
    <span className="block text-ink-muted">
      <span className="yaziyor" aria-label={t("typingAria")}>
        {text} <span>•</span>
        <span>•</span>
        <span>•</span>
      </span>
      <span className="ml-2 text-xs tabular-nums opacity-70">{clock}</span>
      {local && (queued || sec > 25) && (
        <span className="mt-1 block text-xs italic opacity-80">
          {queued
            ? t("localQueued")
            : t("localSlow")}
        </span>
      )}
    </span>
  );
}

type BlockKind = "image" | "voice" | "music" | "video" | "scene";

const BLOCK_RE: Record<BlockKind, RegExp> = {
  image: /```\s*g[öo]rsel\s*\n([\s\S]*?)```/gi,
  voice: /```\s*seslendirme\s*\n([\s\S]*?)```/gi,
  music: /```\s*m[üu]zik\s*\n([\s\S]*?)```/gi,
  video: /```\s*video\s*\n([\s\S]*?)```/gi,
  scene: /```\s*(?:sahne|scene)\s*\n([\s\S]*?)```/gi,
};



const MIN_LEN: Record<BlockKind, number> = { image: 8, voice: 3, music: 5, video: 8, scene: 20 };

/** Kod Sahnesi bloğunun JSON'u yerine kısa özeti gösterilir. */
function blockPreview(kind: BlockKind, text: string): string {
  if (kind !== "scene") return text;
  if (text.trimStart().startsWith("<")) {
    const title = text.match(/baslik:\s*["'`]([^"'`]{1,80})/)?.[1];
    const dur = text.match(/sure:\s*([\d.]+)/)?.[1];
    const note = text.match(/not:\s*["'`]([^"'`]{1,240})/)?.[1];
    return [title ?? "HTML sahne", dur ? `${dur} sn` : null, "Sinema motoru"].filter(Boolean).join(" · ") + (note ? `\n${note}` : "");
  }
  try {
    const s = JSON.parse(text) as { title?: string; durSec?: number; layers?: unknown[]; note?: string };
    return [s.title, s.durSec ? `${s.durSec} sn` : null, Array.isArray(s.layers) ? `${s.layers.length} katman` : null].filter(Boolean).join(" · ") + (s.note ? `\n${s.note}` : "");
  } catch {
    return `${text.slice(0, 160)}…`;
  }
}

function productionBlocks(text: string): { kind: BlockKind; index: number; text: string }[] {
  const out: { kind: BlockKind; index: number; text: string }[] = [];
  for (const kind of Object.keys(BLOCK_RE) as BlockKind[])
    [...text.matchAll(BLOCK_RE[kind])]
      .map((x) => x[1].trim())
      .filter((x) => x.length > MIN_LEN[kind])
      .slice(0, 2)
      .forEach((t, index) => out.push({ kind, index, text: t }));
  return out;
}

function stripBlocks(text: string): string {
  let t = text;
  for (const re of Object.values(BLOCK_RE)) t = t.replace(re, "");
  return t.trim();
}

/** Diyalektik akış rozeti (Auteur): Tez → Antitez → Sentez */
const STAGE_UI: Record<"tez" | "antitez" | "sentez", { label: string; cls: string; title: string }> = {
  tez: { label: "Tez", cls: "border-line text-ink-muted", title: "İlk taslak" },
  antitez: { label: "Antitez", cls: "border-[#a8432c]/70 text-[#d0705a]", title: "Klişe denetimi + yaratıcı kısıt" },
  sentez: { label: "Sentez", cls: "border-ochre/70 text-ochre", title: "Tez ve antitezin üstüne çıkan son hâl" },
};
function StageBadge({ stage }: { stage: "tez" | "antitez" | "sentez" }) {
  const t = useTranslations("chat");
  const u = STAGE_UI[stage];
  return (
    <span title={t(`stage.${stage}.title`)} className={`rounded-sm border px-1.5 text-[10px] uppercase tracking-wider ${u.cls}`}>
      {t(`stage.${stage}.label`)}
    </span>
  );
}

/** "Hayal Gücünü Zorla" yalnızca yaratıcı metinlerin altında çıkar (sahne, sinopsis, yazı). */
const NON_CREATIVE = new Set(["tech_support", "security_auditor"]);
function mutable(m: Message, att: NonNullable<Message["attachmentsJson"]>): boolean {
  if (m.senderType !== "agent" || att.streaming || att.stage === "antitez" || att.stage === "tez") return false;
  if (att.kind && att.kind !== "main_draft") return false;
  if (m.senderId && NON_CREATIVE.has(m.senderId)) return false;
  return stripBlocks(m.content).trim().length >= 280;
}

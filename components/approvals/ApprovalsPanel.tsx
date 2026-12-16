"use client";

/**
 * Onay Merkezi — onay gerektiren ajanların çıktıları burada bekler.
 * Her karar Zevk Motoru'na akar: taste_feedback + data/dataset/preferences.jsonl + lessons_learned.md.
 * Onay = mühür; revize = ajan notunla yeniden yazar; aynı işte sınır aşılınca Yapımcı devreye girer.
 */
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { api, type ApprovalRow } from "@/components/studio/types";
import Markdown from "@/components/chat/Markdown";
import { WaxSeal } from "@/components/atelier/Seal";
import ReaderNotesImport from "@/components/gallery/ReaderNotesImport";

export default function ApprovalsPanel({
  approvals,
  onClose,
  onDecided,
  variant = "popover",
}: {
  approvals: ApprovalRow[];
  onClose?: () => void;
  onDecided: (id: string) => void;
  variant?: "popover" | "page";
}) {
  const t = useTranslations("approvals");
  useEffect(() => {
    if (!onClose) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <div
      className={
        variant === "page"
          ? "flex min-h-0 w-full flex-1 flex-col bg-panel"
          : "absolute right-3 top-3 z-40 flex max-h-[calc(100%-1.5rem)] w-[460px] flex-col rounded-lg border border-line bg-panel shadow-2xl shadow-black/60"
      }
    >
      <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
        <div>
          <h2 className="font-serif text-xl">{t("title")}</h2>
          <p className="text-xs text-ink-muted">{t("subtitle")}</p>
        </div>
        {onClose && (
          <button onClick={onClose} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">
            {t("close")}
          </button>
        )}
      </div>
      <div className="border-b border-line px-4 py-2">
        <ReaderNotesImport />
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {approvals.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm leading-relaxed text-ink-muted">
            <p className="font-serif text-base text-ink">{t("empty")}</p>
            {t("emptyHint")}
          </div>
        ) : (
          approvals.map((a) => <ApprovalCard key={a.approval.id} row={a} onDecided={onDecided} />)
        )}
      </div>
    </div>
  );
}

function ApprovalCard({ row, onDecided }: { row: ApprovalRow; onDecided: (id: string) => void }) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sealed, setSealed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  /** Düzenleme modu: kurucu metni kendi eliyle düzeltir; düzeltilmiş hâl ana taslak olur */
  const [editing, setEditing] = useState<string | null>(null);
  const a = row.approval;
  const t = useTranslations("approvals");

  const decide = async (status: "approved" | "revision_requested" | "rejected") => {
    setBusy(status);
    setError(null);
    try {
      await api(`/api/approvals/${a.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          feedback: feedback.trim() || undefined,
          editedContent: status === "approved" && editing !== null && editing.trim() !== (a.summary ?? "").trim() ? editing.trim() : undefined,
        }),
      });
      if (status === "approved") {
        // Kart üstünde balmumu damgası iner, sonra kart çekilir
        setSealed(true);
        setTimeout(() => onDecided(a.id), 1100);
      } else onDecided(a.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className="relative overflow-hidden rounded-md bg-paper p-3 text-paper-ink">
      {sealed && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-paper/70">
          <div className="muhur-damga drop-shadow-[0_8px_14px_rgba(0,0,0,0.45)]">
            <WaxSeal size={110} />
          </div>
        </div>
      )}
      <p className="text-[11px] uppercase tracking-wider opacity-60">
        {row.agentName ?? t("agent")}
        {row.taskTitle ? ` · ${row.taskTitle}` : ""}
      </p>
      <h3 className="mt-0.5 font-serif text-lg leading-snug">{a.title}</h3>
      {editing !== null ? (
        <div className="mt-1.5">
          <textarea
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            rows={12}
            aria-label={t("editAria")}
            className="w-full resize-y rounded-md border border-black/20 bg-white/60 px-2.5 py-2 font-serif text-sm leading-relaxed outline-none focus:border-black/40"
          />
          <p className="mt-1 text-[11px] opacity-70">
            {t("editHint")}
            <button onClick={() => setEditing(null)} className="ml-2 underline">
              {t("stopEdit")}
            </button>
          </p>
        </div>
      ) : a.summary && (
        <div className="relative mt-1.5">
          <div
            className={`overflow-hidden text-sm leading-relaxed opacity-90 [&_.text-ink]:text-paper-ink [&_.text-ink-muted]:text-paper-ink/70 ${
              expanded ? "max-h-none" : "max-h-48"
            }`}
          >
            <Markdown text={a.summary} />
          </div>
          {a.summary.length > 500 && (
            <button onClick={() => setExpanded((x) => !x)} className="mt-1 text-xs font-medium text-accent hover:underline">
              {expanded ? t("collapse") : t("readAll")}
            </button>
          )}
        </div>
      )}
      <textarea
        value={feedback}
        onChange={(e) => setFeedback(e.target.value)}
        rows={2}
        placeholder={t("feedbackPh")}
        className="mt-3 w-full resize-none rounded-md border border-black/15 bg-white/50 px-2.5 py-1.5 text-sm outline-none focus:border-black/40"
      />
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button
          onClick={() => decide("rejected")}
          disabled={!!busy}
          className="rounded-md px-3 py-1.5 text-sm text-danger hover:bg-black/5 disabled:opacity-50"
        >
          {t("reject")}
        </button>
        {a.taskId && a.summary && editing === null && (
          <button
            onClick={() => setEditing(a.summary ?? "")}
            disabled={!!busy}
            className="mr-auto rounded-md px-3 py-1.5 text-sm hover:bg-black/5 disabled:opacity-50"
          >
            {t("edit")}
          </button>
        )}
        <button
          onClick={() => decide("revision_requested")}
          disabled={!!busy}
          className="rounded-md border border-black/20 px-3 py-1.5 text-sm hover:bg-black/5 disabled:opacity-50"
        >
          {t("revise")}
        </button>
        <button
          onClick={() => decide("approved")}
          disabled={!!busy}
          className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-50"
        >
          {busy === "approved" ? t("approving") : editing !== null ? t("approveEdited") : t("approve")}
        </button>
      </div>
    </article>
  );
}

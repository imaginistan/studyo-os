"use client";

/**
 * Belgesel Masası: dokuz adım, üç kapı (kaynak, rıza ve telif, olgu) ve son onay.
 * Bütün kurallar sunucudadır; burada yalnızca durum gösterilir ve karar gönderilir.
 */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { DeskView } from "@/lib/documentary/desk";
import { STEPS, type Problem, type StepId, type StepStatus } from "@/lib/documentary/types";
import { api, type Project } from "@/components/studio/types";
import SourcesStep from "./SourcesStep";
import MaterialsStep from "./MaterialsStep";
import CutStep from "./CutStep";
import FinalStep from "./FinalStep";
import { Area, Btn } from "./ui";

interface DeskCtx {
  projectId: string;
  d: DeskView;
  busy: boolean;
  act: (body: Record<string, unknown>) => Promise<boolean>;
  setView: (d: DeskView) => void;
  fail: (message: string) => void;
}
const Ctx = createContext<DeskCtx | null>(null);
export const useDesk = () => useContext(Ctx)!;

const DOT: Record<StepStatus, string> = {
  kilitli: "border border-line",
  hazir: "border border-ochre",
  calisiyor: "animate-nefes bg-ochre",
  onayda: "bg-accent",
  senin_sirand: "bg-accent",
  hata: "bg-danger",
  tamam: "bg-sage",
};
const LIVE = new Set(["documentary", "approvals_changed", "media_changed", "agent_status"]);

export default function DocumentaryDesk({ project, onClose, onOpenApprovals, variant = "modal" }: { project: Project; onClose?: () => void; onOpenApprovals: () => void; variant?: "modal" | "page" }) {
  const t = useTranslations("documentary");
  const c = useTranslations("common");
  const [d, setD] = useState<DeskView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<StepId | null>(null);
  const url = `/api/belgesel/${project.id}`;

  const load = useCallback(() => api<DeskView>(url).then(setD).catch((e) => setError((e as Error).message)), [url]);
  useEffect(() => {
    load();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const on = (ev: Event) => {
      const e = (ev as CustomEvent).detail as { type: string; projectId?: string };
      if (!LIVE.has(e.type) || (e.type === "documentary" && e.projectId !== project.id)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 300);
    };
    window.addEventListener("studyo:event", on);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("studyo:event", on);
    };
  }, [load, project.id]);
  useEffect(() => {
    if (!onClose) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !(e.target as HTMLElement)?.matches?.("input,textarea,select") && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const act = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      setError(null);
      try {
        setD(await api<DeskView>(url, { method: "POST", body: JSON.stringify(body) }));
        return true;
      } catch (e) {
        setError((e as Error).message);
        await load();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [url, load],
  );

  // Seçim yapılmadıysa sıradaki açık adım gösterilir
  const current = d ? (picked ?? STEPS.find((s) => d.steps[s] !== "tamam") ?? "dagitim") : "soru";
  const status = d?.steps[current] ?? "kilitli";

  const inner = (
    <div className="flex min-h-0 flex-1 flex-col">
      {error && (
        <p role="alert" className="flex items-start justify-between gap-3 border-b border-danger/40 bg-danger/10 px-4 py-2 text-sm">
          {error}
          <button onClick={() => setError(null)} className="shrink-0 text-ink-muted hover:text-ink">{c("close")}</button>
        </p>
      )}
      {!d ? (
        <p className="p-6 text-sm text-ink-muted">{c("loading")}</p>
      ) : (
        <Ctx.Provider value={{ projectId: project.id, d, busy, act, setView: setD, fail: setError }}>
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <nav aria-label={t("steps")} className="flex shrink-0 gap-1 overflow-x-auto border-b border-line p-2 md:w-60 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-3">
              {STEPS.map((s, i) => (
                <button
                  key={s}
                  onClick={() => setPicked(s)}
                  aria-current={current === s ? "step" : undefined}
                  className={`flex shrink-0 items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm ${current === s ? "bg-panel-raised text-ink" : "text-ink-muted hover:text-ink"}`}
                >
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT[d.steps[s]]}`} />
                  <span className="whitespace-nowrap">
                    <span className="tabular-nums">{i + 1}.</span> {t(`step.${s}.title`)}
                    <span className="hidden text-xs text-ink-muted md:block">{t(`status.${d.steps[s]}`)}</span>
                  </span>
                </button>
              ))}
            </nav>
            <div className="texture-linen min-h-0 min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
              <div className="mx-auto max-w-4xl space-y-5">
                <header className="space-y-1">
                  <h3 className="font-serif text-2xl">{t(`step.${current}.title`)}</h3>
                  <p className="max-w-2xl text-sm text-ink-muted">{t(`step.${current}.about`)}</p>
                </header>
                <StepBar step={current} status={status} onOpenApprovals={onOpenApprovals} />
                {current === "soru" && <Topic />}
                {current === "arastirma" && <SourcesStep />}
                {current === "itiraz" && d.card && <p className="rounded-lg border border-ochre/40 bg-panel p-4 font-serif text-lg italic">{d.card.kart}</p>}
                {current === "malzeme" && <MaterialsStep />}
                {current === "kurgu" && status !== "kilitli" && <CutStep />}
                {current === "final" && status !== "kilitli" && <FinalStep />}
              </div>
            </div>
          </div>
        </Ctx.Provider>
      )}
    </div>
  );

  if (variant === "page") return inner;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div role="dialog" aria-modal="true" aria-label={t("title")} className="flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl shadow-black/60">
        <div className="texture-wood flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="truncate font-serif text-xl">
            {t("title")} <span className="text-base text-ink-muted">· {project.title}</span>
          </h2>
          <button onClick={onClose} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">{c("close")}</button>
        </div>
        {inner}
      </div>
    </div>
  );
}

/** Adımın durumu ve ajanı başlatan düğme */
function StepBar({ step, status, onOpenApprovals }: { step: StepId; status: StepStatus; onOpenApprovals: () => void }) {
  const t = useTranslations("documentary");
  const { d, act, busy } = useDesk();
  const runs = step !== "malzeme" && step !== "final";
  const again = status === "tamam" || status === "senin_sirand" || status === "hata";
  // Kurguyu yeniden kurdurmak elle yapılan düzeltmeleri siler: önce sorulur
  const [sure, setSure] = useState(false);
  const risky = again && ((step === "kurgu" && d.segments.length > 0) || (step === "soru" && d.steps.soru === "tamam"));
  const start = async () => {
    if (risky && !sure) return setSure(true);
    setSure(false);
    await act({ action: "baslat", step });
  };
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className="flex items-center gap-2"><span className={`size-2 rounded-full ${DOT[status]}`} />{t(`status.${status}`)}</span>
      {status === "onayda" && <Btn onClick={onOpenApprovals} primary>{t("openApprovals")}</Btn>}
      {runs && status !== "kilitli" && status !== "calisiyor" && status !== "onayda" && (
        <Btn onClick={start} disabled={busy || (step === "soru" && !d.topic)} primary={!again}>
          {sure ? t("sure") : again ? t("again") : t(`step.${step}.run`)}
        </Btn>
      )}
      {sure && <span className="text-ink-muted">{t(step === "kurgu" ? "sureCut" : "sureQuestion")}</span>}
      {step === "ek_sahne" && (status === "hazir" || status === "hata") && <Btn onClick={() => act({ action: "ek_atla" })} disabled={busy}>{t("skip")}</Btn>}
      {(d.parseError as Record<string, boolean>)[step] && <span className="text-danger">{t("parseError")}</span>}
      {status === "calisiyor" && <span className="text-ink-muted">{t("inChat")}</span>}
    </div>
  );
}

function Topic() {
  const t = useTranslations("documentary");
  const { d, act } = useDesk();
  return <Area label={t("topic")} value={d.topic} rows={5} placeholder={t("topicPh")} onSave={(text) => act({ action: "konu", text })} />;
}

/** Kapı: kalan sorunları sayar, sorun yoksa kapatma düğmesini açar */
export function Gate({ gate, problems, closed, locked }: { gate: "kaynak" | "haklar" | "olgu"; problems: Problem[]; closed: boolean; locked: boolean }) {
  const t = useTranslations("documentary");
  const { act, busy } = useDesk();
  return (
    <section aria-label={t(`gate.${gate}.title`)} className={`rounded-lg border p-4 ${closed ? "border-sage/60" : "border-accent/60"} bg-panel`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-serif text-lg">{t(`gate.${gate}.title`)}</h4>
          <p className="text-sm text-ink-muted">{closed ? t("gate.closed") : problems.length ? t("gate.left", { n: problems.length }) : t(`gate.${gate}.ready`)}</p>
        </div>
        {!closed && <Btn primary disabled={busy || locked || problems.length > 0} onClick={() => act({ action: "kapi", gate })}>{t(`gate.${gate}.close`)}</Btn>}
      </div>
      {!closed && problems.length > 0 && (
        <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-sm">
          {problems.map((p, i) => <li key={i}>{t(`problem.${p.code}`, { n: p.no ?? 0 })}</li>)}
        </ul>
      )}
    </section>
  );
}

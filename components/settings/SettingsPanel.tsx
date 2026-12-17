"use client";

/**
 * Ayarlar — model bağlantıları.
 * Anahtarlar sunucuda .env.local'e yazılır; tarayıcıya asla geri gönderilmez (yalnızca son 4 hane).
 */
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { api } from "@/components/studio/types";
import { CREATORS_LINE } from "@/lib/credits";
import { ByImaginistan } from "@/components/brand/ByImaginistan";
import { ImageEngineCard, McpPanel, type ImageInfo } from "./McpPanel";
import { EndpointCard, LightProfileCard, type EndpointInfo } from "./EndpointCard";

type ProviderId = "custom" | "anthropic" | "openrouter" | "google" | "ollama";
type Tier = "tier_auteur" | "tier_balanced" | "tier_fast";

interface ProviderRow {
  id: ProviderId;
  label: string;
  help: string;
  envKey: string;
  secret: boolean;
  configured: boolean;
  hint: string;
  ready: boolean;
}
interface SettingsData {
  preferredProvider: "auto" | ProviderId;
  models: Record<ProviderId, Record<Tier, string>>;
  defaults: Record<ProviderId, Record<Tier, string>>;
  ollamaEnabled: boolean;
  ollamaThinking: boolean;
  mcpTools: "auto" | "on" | "off";
  heroProvider?: "auto" | "higgsfield" | "fal";
  costs?: { month: number; total: number; llm: number; image: number; video: number; count: number };
  image: ImageInfo;
  ollama: { url: string; reachable: boolean; models: string[] };
  anyReady: boolean;
  providers: ProviderRow[];
  canEditKeys: boolean;
  profile: "standard" | "light";
  lightModel: string;
  endpoint: EndpointInfo;
}

const TIERS: Tier[] = ["tier_auteur", "tier_balanced", "tier_fast"];

export default function SettingsPanel({ onClose, variant = "modal" }: { onClose?: () => void; variant?: "modal" | "page" }) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const [data, setData] = useState<SettingsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<ProviderId | null>(null);

  useEffect(() => {
    api<SettingsData>("/api/settings")
      .then((d) => {
        setData(d);
        setOpen(d.anyReady ? null : "openrouter");
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (variant !== "modal") return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose, variant]);

  const save = async (patch: Record<string, unknown>) => {
    setError(null);
    const d = await api<SettingsData>("/api/settings", { method: "PUT", body: JSON.stringify(patch) });
    setData(d);
    return d;
  };

  const body = (
    <div className="space-y-4">
      {error && <p className="rounded-md bg-danger/15 px-3 py-2 text-sm text-danger">{error}</p>}
      {!data ? (
        <p className="text-sm italic text-ink-muted">{t("loading")}</p>
      ) : (
        <>
          <div className={`rounded-md px-3 py-2.5 text-sm leading-relaxed ${data.anyReady ? "bg-sage/15" : "bg-ochre/15"}`}>
            {data.anyReady ? (
              <>
                <span className="font-serif text-base text-ink">{t("readyTitle")}</span>{" "}
                <span className="text-ink-muted">{t("readyBody", { list: data.providers.filter((p) => p.ready).map((p) => (t.has(`label.${p.id}`) ? t(`label.${p.id}`) : p.label)).join(", ") })}</span>
              </>
            ) : (
              <>
                <span className="font-serif text-base text-ink">{t("noneTitle")}</span>{" "}
                <span className="text-ink-muted">{t.rich("noneBody", { code: (c) => <code>{c}</code> })}</span>
              </>
            )}
          </div>

          {!data.canEditKeys && (
            <p className="rounded-md border border-line px-3 py-2 text-xs leading-relaxed text-ink-muted">
              {t("remoteKeys")}
            </p>
          )}

          <EndpointCard info={data.endpoint} canEdit={data.canEditKeys} save={save} />
          <LightProfileCard profile={data.profile} model={data.lightModel} save={(p) => save(p).catch((er) => setError(er.message))} />

          <ul className="space-y-2">
            {data.providers.filter((p) => p.id !== "custom").map((p) => (
              <ProviderCard
                key={p.id}
                p={p}
                data={data}
                open={open === p.id}
                onToggle={() => setOpen((o) => (o === p.id ? null : p.id))}
                save={save}
              />
            ))}
          </ul>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-panel-raised/40 px-3 py-2.5">
            <input
              type="checkbox"
              checked={data.ollamaEnabled}
              onChange={(e) => save({ ollamaEnabled: e.target.checked }).catch((er) => setError(er.message))}
              className="mt-1 size-4 accent-[var(--ui-accent)]"
            />
            <span className="text-sm">
              {t("useOllama")}
              <span className="block text-xs leading-relaxed text-ink-muted">
                {t("useOllamaHint")}
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-panel-raised/40 px-3 py-2.5">
            <input
              type="checkbox"
              checked={data.ollamaThinking}
              onChange={(e) => save({ ollamaThinking: e.target.checked }).catch((er) => setError(er.message))}
              className="mt-1 size-4 accent-[var(--ui-accent)]"
            />
            <span className="text-sm">
              {t("thinking")}
              <span className="block text-xs leading-relaxed text-ink-muted">
                {t("thinkingHint")}
              </span>
            </span>
          </label>

          <label className="block text-sm">
            <span className="text-xs text-ink-muted">{t("priority")}</span>
            <select
              value={data.preferredProvider}
              onChange={(e) => save({ preferredProvider: e.target.value }).catch((er) => setError(er.message))}
              className="mt-1 w-full rounded-md border border-line bg-bg px-2.5 py-2 text-sm text-ink"
            >
              <option value="auto">{t("auto")}</option>
              {data.providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {t("first", { label: t.has(`label.${p.id}`) ? t(`label.${p.id}`) : p.label })}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t.rich("perAgent", { code: (c) => <code>{c}</code> })}
          </p>

          {data.costs && (
            <div className="rounded-lg border border-line px-3.5 py-2.5 text-sm">
              <span className="font-serif">{t("monthSpend")} </span>
              <strong>≈{data.costs.month.toFixed(3)} $</strong>
              <span className="text-xs text-ink-muted">
                {" "}· {t("spendDetail", { llm: data.costs.llm.toFixed(3), image: data.costs.image.toFixed(3), video: data.costs.video.toFixed(3), count: data.costs.count })}
              </span>
            </div>
          )}
          <ImageEngineCard image={data.image} heroPref={data.heroProvider} canEdit={data.canEditKeys} save={save} />
          <McpPanel canEdit={data.canEditKeys} mcpTools={data.mcpTools} save={save} />
        </>
      )}
      <footer className="border-t border-line pt-3 text-center text-xs text-ink-muted">
        <span className="font-serif text-ink">Stüdyo OS</span> · {tc("credit", { names: CREATORS_LINE })} · studyo-os.org · {t("footer")}
        <div className="mt-2"><ByImaginistan /></div>
      </footer>
    </div>
  );

  if (variant === "page") return body;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-6" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={t("aria")}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-xl border border-line bg-panel shadow-2xl shadow-black/60 sm:rounded-xl"
      >
        <div className="flex items-baseline justify-between border-b border-line px-5 py-3.5">
          <div>
            <h2 className="font-serif text-xl">{t("title")}</h2>
            <p className="text-xs text-ink-muted">{t("subtitle")}</p>
          </div>
          <button onClick={onClose} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">
            {t("close")}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{body}</div>
      </div>
    </div>
  );
}

function ProviderCard({
  p,
  data,
  open,
  onToggle,
  save,
}: {
  p: ProviderRow;
  data: SettingsData;
  open: boolean;
  onToggle: () => void;
  save: (patch: Record<string, unknown>) => Promise<SettingsData>;
}) {
  const t = useTranslations("settings");
  const [key, setKey] = useState(p.id === "ollama" ? data.ollama.url : "");
  const [models, setModels] = useState<string[] | null>(p.id === "ollama" && data.ollama.reachable ? data.ollama.models : null);
  const [draft, setDraft] = useState(data.models[p.id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const saveKey = () =>
    run("key", async () => {
      const d =
        p.id === "ollama" ? await save({ ollamaUrl: key.trim() }) : await save({ keys: { [p.id]: key.trim() } });
      if (p.id !== "ollama") setKey("");
      const row = d.providers.find((x) => x.id === p.id);
      setMsg({ ok: true, text: row?.ready ? t("savedTry") : t("saved") });
    });

  const removeKey = () =>
    run("remove", async () => {
      await save({ keys: { [p.id]: "" } });
      setMsg({ ok: true, text: t("keyRemoved") });
    });

  const fetchModels = () =>
    run("models", async () => {
      const d = await api<{ models: string[] }>(`/api/settings/models?provider=${p.id}`);
      setModels(d.models);
      setMsg({ ok: true, text: t("modelsFound", { n: d.models.length }) });
    });

  const saveModels = () =>
    run("tiers", async () => {
      await save({ models: { [p.id]: draft } });
      setMsg({ ok: true, text: t("modelsSaved") });
    });

  return (
    <li className="rounded-lg border border-line">
      <button onClick={onToggle} className="flex w-full items-center gap-3 px-3.5 py-3 text-left" aria-expanded={open}>
        <span className={`size-2 shrink-0 rounded-full ${p.ready ? "bg-sage" : p.configured ? "bg-ochre" : "bg-line"}`} />
        <span className="min-w-0 flex-1">
          <span className="block font-serif text-base leading-tight">{t.has(`label.${p.id}`) ? t(`label.${p.id}`) : p.label}</span>
          <span className="block truncate text-xs text-ink-muted">
            {p.id === "ollama"
              ? data.ollama.reachable
                ? t("ollamaOn", { n: data.ollama.models.length })
                : t("ollamaOff")
              : p.configured
                ? t("keySaved", { hint: p.hint })
                : t.has(`help.${p.id}`) ? t(`help.${p.id}`) : p.help}
          </span>
        </span>
        <span className="text-ink-muted" aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-line px-3.5 py-3">
          {data.canEditKeys && (
            <div>
              <label className="text-xs text-ink-muted" htmlFor={`k-${p.id}`}>
                {p.id === "ollama" ? t("ollamaUrl") : p.configured ? t("newKey") : t("apiKey")}
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id={`k-${p.id}`}
                  type={p.secret ? "password" : "text"}
                  autoComplete="off"
                  spellCheck={false}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder={p.id === "ollama" ? "http://127.0.0.1:11434" : t("pasteKey")}
                  className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2.5 py-2 font-mono text-sm text-ink outline-none focus:border-ochre"
                />
                <button
                  onClick={saveKey}
                  disabled={!!busy || (p.secret && !key.trim())}
                  className="rounded-md bg-accent px-3 py-2 text-sm text-accent-ink disabled:opacity-40"
                >
                  {busy === "key" ? "…" : t("save")}
                </button>
              </div>
              {p.secret && p.configured && (
                <button onClick={removeKey} disabled={!!busy} className="mt-1 text-xs text-danger hover:underline">
                  {t("removeKey")}
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={fetchModels}
              disabled={!!busy || (!p.configured && p.id !== "ollama")}
              className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-panel-raised disabled:opacity-40"
            >
              {busy === "models" ? t("connecting") : t("fetchModels")}
            </button>
          </div>

          <datalist id={`m-${p.id}`}>{models?.slice(0, 400).map((m) => <option key={m} value={m} />)}</datalist>
          <div className="grid gap-2 sm:grid-cols-3">
            {TIERS.map((tier) => (
              <label key={tier} className="block text-xs text-ink-muted">
                {t(`tier.${tier}`)}
                <input
                  list={`m-${p.id}`}
                  value={draft[tier]}
                  onChange={(e) => setDraft((d) => ({ ...d, [tier]: e.target.value }))}
                  placeholder={p.id === "ollama" ? t("firstInstalled") : data.defaults[p.id][tier]}
                  className="mt-1 w-full rounded-md border border-line bg-bg px-2 py-1.5 font-mono text-[13px] text-ink outline-none focus:border-ochre"
                />
              </label>
            ))}
          </div>
          <div className="flex justify-end">
            <button
              onClick={saveModels}
              disabled={!!busy}
              className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-panel-raised disabled:opacity-40"
            >
              {busy === "tiers" ? "…" : t("saveModels")}
            </button>
          </div>
          {msg && <p className={`text-xs ${msg.ok ? "text-sage" : "text-danger"}`}>{msg.text}</p>}
        </div>
      )}
    </li>
  );
}

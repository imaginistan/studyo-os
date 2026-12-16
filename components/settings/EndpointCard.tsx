"use client";

/**
 * Model Bağlantısı: OpenAI uyumlu tek uç nokta (Base URL + API anahtarı + model adı)
 * ve ekran kartsız bilgisayarlar için "Hafif yerel profil" düğmesi.
 * Anahtar sunucuda .env.local'e yazılır; tarayıcıya yalnızca son 4 hanesi döner.
 */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { api } from "@/components/studio/types";

export interface EndpointPreset {
  id: string;
  label: string;
  baseUrl: string;
  needsKey: boolean;
  local: boolean;
  example: string;
}
export interface EndpointInfo {
  baseUrl: string;
  keyHint: string;
  model: string;
  local: boolean;
  ready: boolean;
  presets: readonly EndpointPreset[];
}

type Save = (patch: Record<string, unknown>) => Promise<unknown>;

export function EndpointCard({ info, canEdit, save }: { info: EndpointInfo; canEdit: boolean; save: Save }) {
  const t = useTranslations("settings");
  const initialPreset = info.presets.find((p) => p.baseUrl === info.baseUrl)?.id ?? (info.baseUrl ? "custom" : "ollama");
  const [preset, setPreset] = useState(initialPreset);
  const [base, setBase] = useState(info.baseUrl || info.presets[0]?.baseUrl || "");
  const [key, setKey] = useState("");
  const [model, setModel] = useState(info.model);
  const [models, setModels] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const current = info.presets.find((p) => p.id === preset);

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

  const pickPreset = (id: string) => {
    setPreset(id);
    setModels(null);
    const p = info.presets.find((x) => x.id === id);
    if (p) setBase(p.baseUrl);
  };

  const test = () =>
    run("test", async () => {
      const d = await api<{ models: string[] }>("/api/settings/models", {
        method: "POST",
        body: JSON.stringify({ baseUrl: base, apiKey: key.trim() || undefined }),
      });
      setModels(d.models);
      if (!model && d.models[0]) setModel(d.models[0]);
      setMsg({ ok: true, text: t("endpointTestOk", { n: d.models.length }) });
    });

  const store = () =>
    run("save", async () => {
      if (!model.trim()) throw new Error(t("endpointNeedsModel"));
      const patch: Record<string, unknown> = { customBaseUrl: base.trim(), customModel: model.trim() };
      if (key.trim()) patch.keys = { custom: key.trim() };
      await save(patch);
      setKey("");
      setMsg({ ok: true, text: t("endpointSaved") });
    });

  const clear = () =>
    run("clear", async () => {
      await save({ customBaseUrl: "", customModel: "", keys: { custom: "" } });
      setModel("");
      setMsg({ ok: true, text: t("endpointCleared") });
    });

  return (
    <section className="rounded-lg border border-line bg-panel-raised/30 px-3.5 py-3">
      <div className="flex items-start gap-3">
        <span className={`mt-2 size-2 shrink-0 rounded-full ${info.ready ? "bg-sage" : info.baseUrl ? "bg-ochre" : "bg-line"}`} />
        <div className="min-w-0 flex-1">
          <h3 className="font-serif text-base leading-tight">{t("endpointTitle")}</h3>
          <p className="text-xs leading-relaxed text-ink-muted">{t("endpointSub")}</p>
          {info.ready && (
            <p className="mt-1 truncate text-xs text-sage">
              {t("endpointActive", { model: info.model, base: info.baseUrl })} · {info.local ? t("endpointLocal") : t("endpointRemote")}
            </p>
          )}
        </div>
      </div>

      {canEdit && (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("endpointPreset")}>
            {info.presets.map((p) => (
              <button
                key={p.id}
                role="radio"
                aria-checked={preset === p.id}
                onClick={() => pickPreset(p.id)}
                className={`rounded-full border px-2.5 py-1 text-xs ${preset === p.id ? "border-ochre bg-ochre/15 text-ink" : "border-line text-ink-muted hover:text-ink"}`}
              >
                {p.label}
                {p.local && <span className="ml-1 opacity-60">⌂</span>}
              </button>
            ))}
            <button
              role="radio"
              aria-checked={preset === "custom"}
              onClick={() => setPreset("custom")}
              className={`rounded-full border px-2.5 py-1 text-xs ${preset === "custom" ? "border-ochre bg-ochre/15 text-ink" : "border-line text-ink-muted hover:text-ink"}`}
            >
              {t("endpointCustom")}
            </button>
          </div>

          <label className="block text-xs text-ink-muted">
            {t("endpointBase")}
            <input
              value={base}
              onChange={(e) => {
                setBase(e.target.value);
                setPreset("custom");
              }}
              spellCheck={false}
              placeholder="http://localhost:11434/v1"
              className="mt-1 w-full rounded-md border border-line bg-bg px-2.5 py-1.5 font-mono text-[13px] text-ink outline-none focus:border-ochre"
            />
          </label>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs text-ink-muted">
              {t("endpointKey")}
              <input
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder={current && !current.needsKey ? t("endpointKeyLocal") : info.keyHint || "sk-…"}
                className="mt-1 w-full rounded-md border border-line bg-bg px-2.5 py-1.5 font-mono text-[13px] text-ink outline-none focus:border-ochre"
              />
            </label>
            <label className="block text-xs text-ink-muted">
              {t("endpointModel")}
              <input
                list="endpoint-models"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                spellCheck={false}
                placeholder={current?.example ?? ""}
                className="mt-1 w-full rounded-md border border-line bg-bg px-2.5 py-1.5 font-mono text-[13px] text-ink outline-none focus:border-ochre"
              />
              <datalist id="endpoint-models">{models?.slice(0, 400).map((m) => <option key={m} value={m} />)}</datalist>
            </label>
          </div>
          {info.keyHint && <p className="text-[11px] text-ink-muted">{t("endpointKeySaved", { hint: info.keyHint })}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <button onClick={test} disabled={!!busy || !base.trim()} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-panel-raised disabled:opacity-40">
              {busy === "test" ? t("connecting") : t("endpointTest")}
            </button>
            <button onClick={store} disabled={!!busy || !base.trim()} className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-40">
              {busy === "save" ? "…" : t("endpointSave")}
            </button>
            {info.baseUrl && (
              <button onClick={clear} disabled={!!busy} className="ml-auto text-xs text-danger hover:underline">
                {t("endpointClear")}
              </button>
            )}
          </div>
          {msg && <p className={`text-xs ${msg.ok ? "text-sage" : "text-danger"}`}>{msg.text}</p>}
        </div>
      )}
    </section>
  );
}

export function LightProfileCard({ profile, model, save }: { profile: "standard" | "light"; model: string; save: Save }) {
  const t = useTranslations("settings");
  const [busy, setBusy] = useState(false);
  const apply = async (p: "light" | "standard") => {
    setBusy(true);
    try {
      await save({ profile: p });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={`rounded-lg border px-3.5 py-3 ${profile === "light" ? "border-sage/60 bg-sage/10" : "border-line"}`}>
      <h3 className="font-serif text-base leading-tight">{t("lightTitle")}</h3>
      <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{t.rich("lightBody", { model, code: (c) => <code>{c}</code> })}</p>
      <div className="mt-2 flex items-center gap-3">
        {profile === "light" ? (
          <>
            <span className="text-xs text-sage">{t("lightOn")}</span>
            <button onClick={() => apply("standard")} disabled={busy} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-panel-raised disabled:opacity-40">
              {t("lightOff")}
            </button>
          </>
        ) : (
          <button onClick={() => apply("light")} disabled={busy} className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-40">
            {busy ? "…" : t("lightApply")}
          </button>
        )}
      </div>
    </section>
  );
}

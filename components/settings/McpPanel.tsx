"use client";

/** Ayarlar → Medya Motorları ve MCP Bağlantıları */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/components/studio/types";

interface Server {
  name: string;
  type: string;
  enabled: boolean;
  native: boolean;
  state: "connected" | "idle" | "disabled" | "missing_env" | "error" | "connecting";
  detail: string;
  tools: string[];
  requiresApproval: boolean;
  notes?: string;
  usedBy: number;
}

const DOT: Record<Server["state"], string> = {
  connected: "bg-sage",
  idle: "bg-line",
  disabled: "bg-line opacity-40",
  missing_env: "bg-ochre",
  error: "bg-danger",
  connecting: "animate-nefes bg-ochre",
};

export interface ImageInfo {
  active: string | null;
  route: "auto" | "free" | "local" | "hero";
  summary: string;
  falHint: string;
  hfHint: string;
  comfyUrl: string;
  comfy: { reachable: boolean; checkpoints: string[] };
  fal: { configured: boolean };
  hf: { token: boolean; models: string[] };
  higgsHint: string;
  hero: { id: "fal" | "higgsfield" | null; via: string | null; name: string; imageCost: string; clipCost: string; higgsfield: { apiKey: boolean; cli: boolean } };
}

const HERO_PREFS: ("auto" | "higgsfield" | "fal")[] = ["auto", "higgsfield", "fal"];

const ROUTES: ImageInfo["route"][] = ["auto", "free", "local", "hero"];

function KeyRow({ value, setValue, placeholder, onSave, onDelete, configured }: { value: string; setValue: (v: string) => void; placeholder: string; onSave: () => void; onDelete?: () => void; configured: boolean }) {
  const t = useTranslations("mcp");
  return (
    <div className="flex gap-2">
      <input
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2.5 py-2 font-mono text-sm outline-none focus:border-ochre"
      />
      <button onClick={onSave} disabled={!value.trim()} className="rounded-md bg-accent px-3 py-2 text-sm text-accent-ink disabled:opacity-40">
        {t("save")}
      </button>
      {configured && onDelete && (
        <button onClick={onDelete} className="rounded-md border border-line px-2.5 py-2 text-sm">
          {t("delete")}
        </button>
      )}
    </div>
  );
}

export function ImageEngineCard({
  image,
  canEdit,
  save,
  heroPref = "auto",
}: {
  image: ImageInfo;
  heroPref?: "auto" | "higgsfield" | "fal";
  canEdit: boolean;
  save: (patch: Record<string, unknown>) => Promise<unknown>;
}) {
  const t = useTranslations("mcp");
  const [key, setKey] = useState("");
  const [hf, setHf] = useState("");
  const [hk, setHk] = useState("");
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const run = (p: Promise<unknown>, ok: string) =>
    p.then(() => setMsg(ok)).catch((e: Error) => setMsg(e.message));
  return (
    <div className="space-y-3 rounded-lg border border-line px-3.5 py-3">
      <div className="flex items-center gap-2.5">
        <span className={`size-2 shrink-0 rounded-full ${image.active ? "bg-sage" : "bg-ochre"}`} />
        <span className="font-serif text-base">{t("engines")}</span>
      </div>
      <p className="text-xs leading-relaxed text-ink-muted">{image.summary}</p>

      <div>
        <p className="mb-1.5 text-xs uppercase tracking-wider text-ink-muted">{t("routing")}</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label={t("routing")}>
          {ROUTES.map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={image.route === r}
              onClick={() => run(save({ imageRoute: r }), t("routeSet", { label: t(`route.${r}.label`) }))}
              className={`rounded-md border px-2.5 py-2 text-left ${image.route === r ? "border-ochre bg-ochre/15" : "border-line hover:bg-panel-raised"}`}
            >
              <span className="block text-sm">{t(`route.${r}.label`)}</span>
              <span className="block text-[11px] leading-snug text-ink-muted">{t(`route.${r}.hint`)}</span>
            </button>
          ))}
        </div>
      </div>

      <ul className="space-y-1 text-xs leading-relaxed text-ink-muted">
        <li>
          {t.rich("voice", { b: (c) => <strong className="text-ink">{c}</strong> })}
        </li>
        <li>
          {t.rich("music", { b: (c) => <strong className="text-ink">{c}</strong> })}
        </li>
        <li>
          {t.rich("video", { b: (c) => <strong className="text-ink">{c}</strong>, hero: image.hero.id ? t("heroNow", { name: image.hero.name, cost: image.hero.clipCost }) : t("heroDefault") })}
        </li>
        <li>
          {t.rich("edit", { b: (c) => <strong className="text-ink">{c}</strong> })}
        </li>
      </ul>

      {canEdit && (
        <div className="space-y-2">
          <p className="text-xs leading-relaxed text-ink-muted">
            {t.rich("hfInfo", { b: (c) => <strong className="text-ink">{c}</strong> })}
          </p>
          <KeyRow
            value={hf}
            setValue={setHf}
            configured={image.hf.token}
            placeholder={image.hf.token ? t("hfSaved", { hint: image.hfHint }) : t("hfPaste")}
            onSave={() => run(save({ keys: { hf: hf.trim() } }).then(() => setHf("")), t("keySavedMsg", { name: "Hugging Face" }))}
            onDelete={() => run(save({ keys: { hf: "" } }), t("keyRemovedMsg", { name: "Hugging Face" }))}
          />
          <div className="space-y-2 rounded-md border border-line/70 px-2.5 py-2.5">
            <p className="text-xs uppercase tracking-wider text-ink-muted">{t("heroTitle", { name: image.hero.id ? image.hero.name : t("notConnected") })}</p>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={t("heroAria")}>
              {HERO_PREFS.map((r) => (
                <button
                  key={r}
                  role="radio"
                  aria-checked={heroPref === r}
                  onClick={() => run(save({ heroProvider: r }), t("heroSet", { label: t(`hero.${r}.label`) }))}
                  className={`rounded-md border px-2 py-1.5 text-left ${heroPref === r ? "border-ochre bg-ochre/15" : "border-line hover:bg-panel-raised"}`}
                >
                  <span className="block text-sm">{t(`hero.${r}.label`)}</span>
                  <span className="block text-[11px] leading-snug text-ink-muted">{t(`hero.${r}.hint`)}</span>
                </button>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">
              {t.rich("higgsInfo", { b: (c) => <strong className="text-ink">{c}</strong>, em: (c) => <em>{c}</em>, code: (c) => <code className="font-mono">{c}</code>, cli: image.hero.higgsfield.cli ? t("cliFound") : t("cliMissing") })}
            </p>
            <KeyRow
              value={hk}
              setValue={setHk}
              configured={image.hero.higgsfield.apiKey}
              placeholder={image.hero.higgsfield.apiKey ? t("higgsSaved", { hint: image.higgsHint }) : t("higgsPaste")}
              onSave={() => run(save({ keys: { higgsfield: hk.trim() } }).then(() => setHk("")), t("keySavedMsg", { name: "Higgsfield" }))}
              onDelete={() => run(save({ keys: { higgsfield: "" } }), t("keyRemovedMsg", { name: "Higgsfield" }))}
            />
          </div>
          <p className="pt-1 text-xs leading-relaxed text-ink-muted">
            {t.rich("falInfo", { b: (c) => <strong className="text-ink">{c}</strong> })}
          </p>
          <KeyRow
            value={key}
            setValue={setKey}
            configured={image.fal.configured}
            placeholder={image.fal.configured ? t("falSaved", { hint: image.falHint }) : t("falPaste")}
            onSave={() => run(save({ keys: { fal: key.trim() } }).then(() => setKey("")), t("keySavedMsg", { name: "fal.ai" }))}
            onDelete={() => run(save({ keys: { fal: "" } }), t("keyRemovedMsg", { name: "fal.ai" }))}
          />
          <p className="pt-1 text-xs leading-relaxed text-ink-muted">
            {t.rich("comfyInfo", { b: (c) => <strong className="text-ink">{c}</strong>, state: image.comfy.reachable ? (image.comfy.checkpoints.length ? t("comfyOnModel", { model: image.comfy.checkpoints[0] }) : t("comfyOnNoModel")) : t("comfyOff") })}
          </p>
          <div className="flex gap-2">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={t("comfyUrl", { url: image.comfyUrl })}
              className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2.5 py-2 font-mono text-sm outline-none focus:border-ochre"
            />
            <button
              onClick={() => run(save({ comfyUrl: url.trim() }).then(() => setUrl("")), t("comfySaved"))}
              disabled={!url.trim()}
              className="rounded-md border border-line px-3 py-2 text-sm disabled:opacity-40"
            >
              {t("save")}
            </button>
          </div>
        </div>
      )}
      {msg && <p className="text-xs text-ink-muted">{msg}</p>}
    </div>
  );
}

export function McpPanel({
  canEdit,
  mcpTools,
  save,
}: {
  canEdit: boolean;
  mcpTools: "auto" | "on" | "off";
  save: (patch: Record<string, unknown>) => Promise<unknown>;
}) {
  const t = useTranslations("mcp");
  const [servers, setServers] = useState<Server[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", type: "stdio", command: "npx", args: "", url: "", notes: "" });

  const load = useCallback(() => {
    api<{ servers: Server[] }>("/api/mcp-sunucular")
      .then((d) => setServers(d.servers))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const act = async (payload: Record<string, unknown>) => {
    setError(null);
    try {
      const d = await api<{ servers: Server[] }>("/api/mcp-sunucular", { method: "POST", body: JSON.stringify(payload) });
      setServers(d.servers);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  const connect = (name: string) => {
    setServers((xs) => xs?.map((s) => (s.name === name ? { ...s, state: "connecting", detail: t("connectingDetail") } : s)) ?? null);
    act({ action: "connect", name });
  };

  const add = async () => {
    const ok = await act({
      action: "add",
      name: form.name.trim(),
      type: form.type,
      ...(form.type === "stdio"
        ? { command: form.command.trim(), args: form.args.trim() ? form.args.trim().split(/\s+/) : [] }
        : { url: form.url.trim() }),
      notes: form.notes.trim() || undefined,
    });
    if (ok) {
      setAdding(false);
      setForm({ name: "", type: "stdio", command: "npx", args: "", url: "", notes: "" });
    }
  };

  return (
    <div className="space-y-2.5 rounded-lg border border-line px-3.5 py-3">
      <div className="flex items-baseline justify-between">
        <span className="font-serif text-base">{t("title")}</span>
        <button onClick={load} className="text-xs text-ink-muted hover:text-ink">
          {t("refresh")}
        </button>
      </div>
      <p className="text-xs leading-relaxed text-ink-muted">
        {t("intro")}
      </p>
      {error && <p className="rounded-md bg-danger/15 px-2.5 py-1.5 text-xs text-danger">{error}</p>}
      {!servers ? (
        <p className="text-xs italic text-ink-muted">{t("checking")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {servers.map((s) => (
            <li key={s.name} className="flex items-start gap-2.5 py-2">
              <span className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT[s.state]}`} title={s.state} />
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-mono">{s.name}</span>
                  <span className="ml-1.5 text-[11px] text-ink-muted">
                    {s.native ? t("builtin") : s.type} · {t("usedBy", { n: s.usedBy })}{s.requiresApproval ? ` · ${t("approval")}` : ""}
                  </span>
                </p>
                <p className="text-xs leading-snug text-ink-muted">{s.detail}</p>
                {s.tools.length > 0 && <p className="mt-0.5 truncate text-[11px] text-ink-muted/80">{s.tools.join(", ")}</p>}
              </div>
              {!s.native && s.enabled && (s.state === "idle" || s.state === "error") && (
                <button onClick={() => connect(s.name)} className="rounded-md border border-line px-2 py-1 text-xs hover:bg-panel-raised">
                  {t("connect")}
                </button>
              )}
              {canEdit && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted" title={s.enabled ? t("turnOff") : t("turnOn")}>
                  <input
                    type="checkbox"
                    checked={s.enabled}
                    onChange={(e) => act({ action: "toggle", name: s.name, enabled: e.target.checked })}
                    className="size-4 accent-[var(--ui-accent)]"
                  />
                </label>
              )}
            </li>
          ))}
        </ul>
      )}

      <label className="block text-sm">
        <span className="text-xs text-ink-muted">{t("useTools")}</span>
        <select
          value={mcpTools}
          onChange={(e) => save({ mcpTools: e.target.value }).catch((er) => setError(er.message))}
          className="mt-1 w-full rounded-md border border-line bg-bg px-2.5 py-2 text-sm"
        >
          <option value="auto">{t("toolsAuto")}</option>
          <option value="on">{t("toolsOn")}</option>
          <option value="off">{t("toolsOff")}</option>
        </select>
      </label>

      {canEdit &&
        (adding ? (
          <div className="space-y-2 rounded-md bg-panel-raised/50 p-2.5">
            <div className="flex gap-2">
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t("namePh")}
                className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1.5 font-mono text-sm"
              />
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="rounded-md border border-line bg-bg px-2 text-sm">
                <option value="stdio">{t("stdio")}</option>
                <option value="http">http</option>
                <option value="sse">sse</option>
              </select>
            </div>
            {form.type === "stdio" ? (
              <div className="flex gap-2">
                <input value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} placeholder={t("command")} className="w-24 rounded-md border border-line bg-bg px-2 py-1.5 font-mono text-sm" />
                <input value={form.args} onChange={(e) => setForm({ ...form, args: e.target.value })} placeholder={t("args")} className="min-w-0 flex-1 rounded-md border border-line bg-bg px-2 py-1.5 font-mono text-sm" />
              </div>
            ) : (
              <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" className="w-full rounded-md border border-line bg-bg px-2 py-1.5 font-mono text-sm" />
            )}
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder={t("notes")} className="w-full rounded-md border border-line bg-bg px-2 py-1.5 text-sm" />
            <p className="text-[11px] leading-snug text-ink-muted">{t("envHint", { ref: "${ANAHTAR_ADI}" })}</p>
            <div className="flex gap-2">
              <button onClick={add} disabled={!form.name.trim()} className="rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-40">
                {t("add")}
              </button>
              <button onClick={() => setAdding(false)} className="rounded-md px-3 py-1.5 text-sm text-ink-muted">
                {t("cancel")}
              </button>
            </div>
          </div>
        ) : (
          <button onClick={() => setAdding(true)} className="rounded-md border border-dashed border-line px-3 py-1.5 text-sm text-ink-muted hover:text-ink">
            {t("addServer")}
          </button>
        ))}

      <div className="rounded-md bg-panel-raised/50 px-2.5 py-2 text-xs leading-relaxed text-ink-muted">
        {t.rich("selfServer", { b: (c) => <strong className="text-ink">{c}</strong>, code: (c) => <code className="text-ochre">{c}</code> })}
      </div>
    </div>
  );
}

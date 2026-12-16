"use client";

/**
 * No-Code Ajan Stüdyosu: kod yazmadan ajan ekle/düzenle, model katmanı ve MCP yetkisi seç,
 * PDF/Markdown belgelerini sürükleyip ajanın (ya da tüm stüdyonun) kütüphanesine ekle.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StudioTheme } from "@/theme/types";
import KitButtons from "./KitButtons";
import Principles from "./Principles";
import {
  api,
  shortRoomName,
  TIER_INFO,
  type Agent,
  type Department,
  type LibraryDoc,
  type McpSummary,
  type ModelTier,
} from "@/components/studio/types";

interface Props {
  theme: StudioTheme;
  agents: Agent[];
  departments: Department[];
  mcpServers: McpSummary[];
  initialAgentId?: string;
  onClose: () => void;
  onSaved: (a: Agent) => void;
}

type Draft = Omit<Agent, "roomId" | "source"> & { isNew: boolean };

const TR: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };
function slugify(name: string) {
  return name
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşüâîû]/g, (c) => TR[c] ?? c)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

function emptyDraft(department: string): Draft {
  return {
    isNew: true,
    id: "",
    name: "",
    department,
    roleTitle: "",
    systemPrompt: "",
    modelTier: "tier_balanced",
    modelId: null,
    allowedMcps: ["memory"],
    requiresApproval: false,
    isActive: true,
  };
}

export default function AgentStudio(p: Props) {
  const t = useTranslations("agentStudio");
  const [query, setQuery] = useState("");
  const firstId = p.initialAgentId ?? (p.agents.some((a) => a.id === "director") ? "director" : p.agents[0]?.id);
  const [draft, setDraft] = useState<Draft>(() => {
    const a = p.agents.find((x) => x.id === firstId);
    return a ? { ...a, isNew: false } : emptyDraft(p.departments[0]?.id ?? "");
  });
  const [idTouched, setIdTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<"agent" | "skills">("agent");
  /** Ajan sayfasında sekme: ayarlar ya da Evrim Hafızası */
  const [agentTab, setAgentTab] = useState<"ayarlar" | "ilkeler">("ayarlar");
  const [principleCounts, setPrincipleCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    const loadCounts = () =>
      api<{ counts: Record<string, number> }>("/api/ilkeler")
        .then((j) => setPrincipleCounts(j.counts))
        .catch(() => {});
    loadCounts();
    const on = (ev: Event) => (ev as CustomEvent).detail?.type === "principles_changed" && loadCounts();
    window.addEventListener("studyo:event", on);
    return () => window.removeEventListener("studyo:event", on);
  }, []);
  const original = useMemo(() => p.agents.find((a) => a.id === draft.id && !draft.isNew), [p.agents, draft.id, draft.isNew]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [p]);

  const dirty = useMemo(() => {
    if (draft.isNew) return !!(draft.name || draft.systemPrompt);
    if (!original) return false;
    const keys = ["name", "department", "roleTitle", "systemPrompt", "modelTier", "modelId", "requiresApproval", "isActive"] as const;
    return keys.some((k) => (draft[k] ?? null) !== (original[k] ?? null)) || draft.allowedMcps.join() !== original.allowedMcps.join();
  }, [draft, original]);

  const open = (next: Draft) => {
    if (dirty && !confirm(t("unsaved"))) return;
    setMode("agent");
    setDraft(next);
    setIdTouched(false);
    setError(null);
    setNotice(null);
  };

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => {
      const n = { ...d, [k]: v };
      if (k === "name" && d.isNew && !idTouched) n.id = slugify(String(v));
      return n;
    });

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    const body = {
      name: draft.name,
      department: draft.department,
      roleTitle: draft.roleTitle,
      systemPrompt: draft.systemPrompt,
      modelTier: draft.modelTier,
      modelId: draft.modelId?.trim() || null,
      allowedMcps: draft.allowedMcps,
      requiresApproval: draft.requiresApproval,
      isActive: draft.isActive,
    };
    try {
      const d = draft.isNew
        ? await api<{ agent: Agent }>("/api/agents", { method: "POST", body: JSON.stringify({ id: draft.id, ...body }) })
        : await api<{ agent: Agent }>(`/api/agents/${draft.id}`, { method: "PATCH", body: JSON.stringify(body) });
      p.onSaved(d.agent);
      setDraft({ ...d.agent, isNew: false });
      setNotice(draft.isNew ? t("joined", { id: d.agent.id }) : t("saved"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const grouped = useMemo(() => {
    const q = query.toLocaleLowerCase("tr-TR");
    return p.departments.map((d) => ({
      dept: d,
      agents: p.agents.filter(
        (a) => a.department === d.id && (!q || a.name.toLocaleLowerCase("tr-TR").includes(q) || a.id.includes(q)),
      ),
    }));
  }, [p.agents, p.departments, query]);

  const field = "mt-1 w-full rounded-md border border-line bg-bg px-3 py-2 text-[15px] text-ink outline-none focus:border-ochre";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-0 backdrop-blur-[2px] md:p-6" onMouseDown={p.onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("title")}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-6xl flex-col overflow-hidden border-line bg-panel shadow-2xl shadow-black/70 md:max-h-[860px] md:flex-row md:rounded-xl md:border"
      >
        {/* Sol: ajan listesi */}
        <nav className="texture-wood flex max-h-[38%] w-full shrink-0 flex-col border-b border-line md:max-h-none md:w-72 md:border-b-0 md:border-r">
          <div className="border-b border-line p-4">
            <h2 className="font-serif text-2xl">{t("heading")}</h2>
            <p className="text-xs text-ink-muted">{t("headingSub", { n: p.agents.length })}</p>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("search")}
              className="mt-3 w-full rounded-md border border-line bg-bg px-3 py-1.5 text-sm outline-none focus:border-ochre"
            />
            <button
              onClick={() => open(emptyDraft(p.departments[1]?.id ?? p.departments[0]?.id ?? ""))}
              className="mt-2 w-full rounded-md bg-accent px-3 py-1.5 text-sm text-accent-ink"
            >
              {t("newAgent")}
            </button>
            <button
              onClick={() => setMode("skills")}
              aria-pressed={mode === "skills"}
              className={`mt-2 w-full rounded-md border px-3 py-1.5 text-sm ${mode === "skills" ? "border-ochre bg-ochre/15 text-ink" : "border-line text-ink/85 hover:bg-panel-raised"}`}
            >
              {t("skillLibrary")}
            </button>
            <KitButtons />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {grouped.map(({ dept, agents }) =>
              agents.length ? (
                <div key={dept.id} className="mb-3">
                  <p className="px-2 pb-1 text-[11px] uppercase tracking-wider text-ink-muted">{shortRoomName(dept.name)}</p>
                  {agents.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => open({ ...a, isNew: false })}
                      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                        !draft.isNew && draft.id === a.id ? "bg-panel-raised text-ink" : "text-ink/85 hover:bg-panel-raised/60"
                      } ${a.isActive ? "" : "opacity-45"}`}
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ background: p.theme.departments[a.department] }} />
                      <span className="truncate">{a.name}</span>
                      {a.source === "user" && <span className="ml-auto text-[10px] text-ochre" title={t("editedInUi")}>●</span>}
                    </button>
                  ))}
                </div>
              ) : null,
            )}
          </div>
        </nav>

        {mode === "skills" ? (
          <SkillLibrary agents={p.agents} onClose={p.onClose} />
        ) : (
        /* Sağ: form */
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-3 md:px-6 md:py-4">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.18em] text-ink-muted">{draft.isNew ? t("newAgentLabel") : `@${draft.id}`}</p>
              <h3 className="truncate font-serif text-2xl">{draft.name || t("unnamed")}</h3>
            </div>
            <button onClick={p.onClose} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">
              {t("close")}
            </button>
          </div>

          {!draft.isNew && (
            <div role="tablist" aria-label="Ajan sayfası" className="flex gap-1 border-b border-line px-4 md:px-6">
              {(
                [
                  ["ayarlar", t("tabSettings")],
                  ["ilkeler", t("tabPrinciples")],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={agentTab === k}
                  onClick={() => setAgentTab(k)}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm ${agentTab === k ? "border-ochre text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
                >
                  {label}
                  {k === "ilkeler" && (principleCounts[draft.id] ?? 0) > 0 && (
                    <span className="ml-1.5 rounded-full bg-ochre/20 px-1.5 text-[11px] text-ochre">{principleCounts[draft.id]}</span>
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
            {!draft.isNew && agentTab === "ilkeler" ? (
              <Principles agentId={draft.id} agentName={draft.name} />
            ) : (
            <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-xs text-ink-muted">
                    {t("name")}
                    <input className={field} value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder={t("namePh")} />
                  </label>
                  <label className="block text-xs text-ink-muted">
                    {t("shortName")}
                    <input
                      className={`${field} font-mono text-sm disabled:opacity-60`}
                      value={draft.id}
                      disabled={!draft.isNew}
                      onChange={(e) => {
                        setIdTouched(true);
                        set("id", e.target.value.toLowerCase());
                      }}
                      placeholder="belgesel_yapimcisi"
                    />
                  </label>
                  <label className="block text-xs text-ink-muted">
                    {t("room")}
                    <select className={field} value={draft.department} onChange={(e) => set("department", e.target.value)}>
                      {p.departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs text-ink-muted">
                    {t("roleTitle")}
                    <input className={field} value={draft.roleTitle} onChange={(e) => set("roleTitle", e.target.value)} placeholder={t("roleTitlePh")} />
                  </label>
                </div>

                <fieldset>
                  <legend className="text-xs text-ink-muted">{t("tier")}</legend>
                  <div className="mt-1 grid gap-2 sm:grid-cols-3">
                    {(Object.keys(TIER_INFO) as ModelTier[]).map((tier) => (
                      <label
                        key={tier}
                        className={`cursor-pointer rounded-md border px-3 py-2 ${draft.modelTier === tier ? "border-accent bg-accent/10" : "border-line hover:border-ink-muted"}`}
                      >
                        <input type="radio" className="sr-only" checked={draft.modelTier === tier} onChange={() => set("modelTier", tier)} />
                        <span className="block font-serif">{t(`tiers.${tier}.label`)}</span>
                        <span className="block text-xs leading-snug text-ink-muted">{t(`tiers.${tier}.hint`)}</span>
                      </label>
                    ))}
                  </div>
                  <label className="mt-2 block text-xs text-ink-muted">
                    {t("specificModel")}
                    <input
                      className={`${field} font-mono text-sm`}
                      value={draft.modelId ?? ""}
                      onChange={(e) => set("modelId", e.target.value)}
                      placeholder={t("specificModelPh")}
                    />
                  </label>
                </fieldset>

                <label className="block text-xs text-ink-muted">
                  {t("systemPrompt")}
                  <textarea
                    className={`${field} min-h-56 resize-y leading-relaxed`}
                    value={draft.systemPrompt}
                    onChange={(e) => set("systemPrompt", e.target.value)}
                    placeholder={t("systemPromptPh")}
                  />
                  <span className="mt-1 block text-[11px]">{t("systemPromptHint")}</span>
                </label>
              </div>

              <div className="space-y-5">
                <fieldset>
                  <legend className="text-xs text-ink-muted">{t("mcp")}</legend>
                  <ul className="mt-1 space-y-1.5">
                    {p.mcpServers.map((m) => {
                      const on = draft.allowedMcps.includes(m.name);
                      return (
                        <li key={m.name}>
                          <label className={`flex cursor-pointer gap-2.5 rounded-md border px-3 py-2 ${on ? "border-sage bg-sage/10" : "border-line"}`}>
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() =>
                                set("allowedMcps", on ? draft.allowedMcps.filter((x) => x !== m.name) : [...draft.allowedMcps, m.name])
                              }
                              className="mt-1 accent-[var(--ui-sage)]"
                            />
                            <span className="min-w-0">
                              <span className="block text-sm">
                                {m.name}
                                {!m.enabled && <span className="ml-1.5 text-[11px] text-ink-muted">{t("off")}</span>}
                                {m.requiresUserApproval && <span className="ml-1.5 text-[11px] text-ochre">{t("paidApproval")}</span>}
                              </span>
                              <span className="block text-[11px] leading-snug text-ink-muted">{m.notes}</span>
                              {m.missingEnv.length > 0 && (
                                <span className="block text-[11px] text-accent">{t("keyNeeded", { keys: m.missingEnv.join(", ") })}</span>
                              )}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </fieldset>

                <div className="space-y-2">
                  <Toggle
                    label={t("needsApproval")}
                    hint={t("needsApprovalHint")}
                    checked={draft.requiresApproval}
                    onChange={(v) => set("requiresApproval", v)}
                  />
                  <Toggle label={t("active")} hint={t("activeHint")} checked={draft.isActive} onChange={(v) => set("isActive", v)} />
                </div>

                {!draft.isNew && <Library agentId={draft.id} agentName={draft.name} />}
                {draft.isNew && (
                  <p className="rounded-md border border-dashed border-line p-3 text-xs text-ink-muted">
                    {t("docsAfterSave")}
                  </p>
                )}
              </div>
            </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 md:px-6">
            <p className="min-w-0 flex-1 truncate text-xs">
              {error ? (
                <span className="text-danger">{error}</span>
              ) : notice ? (
                <span className="text-sage">{notice}</span>
              ) : original?.source === "config" ? (
                <span className="text-ink-muted">{t("fromConfig")}</span>
              ) : null}
            </p>
            <button
              onClick={save}
              disabled={saving || !dirty}
              className="rounded-md bg-accent px-4 py-2 text-sm text-accent-ink disabled:opacity-40"
            >
              {saving ? t("saving") : draft.isNew ? t("createAgent") : t("saveChanges")}
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

interface SkillRow {
  name: string;
  title: string;
  agents: string[];
  keywords: string[];
  raw: string;
  updatedAt: string;
}

const SKILL_TEMPLATE = `---
baslik: Yeni Skill
ajanlar: head_writer
anahtar: anahtar1, anahtar2
---

# Yeni Skill

Bu yöntemin amacı…

## Adımlar
1. …

## Kontrol listesi
- [ ] …
`;

function SkillLibrary({ agents, onClose }: { agents: Agent[]; onClose: () => void }) {
  const [skills, setSkills] = useState<SkillRow[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [raw, setRaw] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const names = useMemo(() => new Map(agents.map((a) => [a.id, a.name])), [agents]);
  const t = useTranslations("agentStudio");

  const load = useCallback(async (pick?: string) => {
    const d = await api<{ skills: SkillRow[] }>("/api/skills");
    setSkills(d.skills);
    const s = d.skills.find((x) => x.name === (pick ?? sel)) ?? d.skills[0];
    if (s && (pick || !sel)) {
      setSel(s.name);
      setName(s.name);
      setRaw(s.raw);
    }
  }, [sel]);
  useEffect(() => {
    load().catch((e) => setMsg({ ok: false, text: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = skills.find((s) => s.name === sel);
  const dirty = !current || current.raw !== raw || current.name !== name;

  const pick = (s: SkillRow) => {
    if (dirty && raw && !confirm(t("unsaved"))) return;
    setSel(s.name);
    setName(s.name);
    setRaw(s.raw);
    setMsg(null);
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ skill: SkillRow }>("/api/skills", { method: "POST", body: JSON.stringify({ name, content: raw, previousName: sel ?? undefined }) });
      await load(r.skill.name);
      setMsg({ ok: true, text: t("skillSaved", { name: r.skill.name }) });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!sel || !confirm(t("skillDeleteConfirm", { name: sel }))) return;
    try {
      await api(`/api/skills?name=${encodeURIComponent(sel)}`, { method: "DELETE" });
      setSel(null);
      setName("");
      setRaw("");
      await load();
      setMsg({ ok: true, text: t("skillDeleted") });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const upload = async (f: File) => {
    const text = await f.text();
    setSel(null);
    setName(f.name.replace(/\.md$/i, ""));
    setRaw(text);
    setMsg({ ok: true, text: t("skillUploaded") });
  };

  // canlı önizleme: başlıktaki ajanlar
  const fm = raw.match(/^---\s*\n([\s\S]*?)\n---/);
  const agentIds = (fm?.[1].match(/^\s*ajanlar\s*:\s*(.*)$/m)?.[1] ?? "").replace(/^\[|\]$/g, "").split(",").map((x) => x.trim()).filter(Boolean);

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-3 md:px-6 md:py-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-ink-muted">{t("skillFolder", { n: skills.length })}</p>
          <h3 className="truncate font-serif text-2xl">{t("skillLibrary")}</h3>
          <p className="text-xs leading-snug text-ink-muted">{t("skillHint")}</p>
        </div>
        <button onClick={onClose} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-panel-raised hover:text-ink">
          {t("close")}
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <ul className="max-h-40 shrink-0 overflow-y-auto border-b border-line p-2 md:max-h-none md:w-60 md:border-b-0 md:border-r">
          {skills.map((s) => (
            <li key={s.name}>
              <button
                onClick={() => pick(s)}
                className={`w-full rounded-md px-2 py-1.5 text-left ${sel === s.name ? "bg-panel-raised" : "hover:bg-panel-raised/60"}`}
              >
                <span className="block truncate text-sm">{s.title}</span>
                <span className="block truncate font-mono text-[11px] text-ink-muted">{s.name}.md</span>
              </button>
            </li>
          ))}
          <li className="mt-2 flex gap-1.5 px-1">
            <button
              onClick={() => {
                setSel(null);
                setName("yeni-skill");
                setRaw(SKILL_TEMPLATE);
                setMsg(null);
              }}
              className="flex-1 rounded-md bg-accent px-2 py-1.5 text-sm text-accent-ink"
            >
              {t("newSkill")}
            </button>
            <button onClick={() => fileRef.current?.click()} className="flex-1 rounded-md border border-line px-2 py-1.5 text-sm hover:bg-panel-raised">
              {t("uploadMd")}
            </button>
            <input ref={fileRef} type="file" accept=".md,text/markdown,text/plain" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </li>
        </ul>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-4 md:px-6">
          <label className="text-xs text-ink-muted">
            {t("fileName")}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-md border border-line bg-bg px-3 py-1.5 font-mono text-sm outline-none focus:border-ochre"
            />
          </label>
          <p className="text-xs text-ink-muted">
            {t("readers")}{" "}
            {agentIds.length ? agentIds.map((id) => <span key={id} className={`mr-1.5 ${names.has(id) ? "text-ink" : "text-danger"}`}>{names.get(id) ?? t("unknownAgent", { id })}</span>) : <em>{t("noReaders")}</em>}
          </p>
          <textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            spellCheck={false}
            aria-label={t("skillContent")}
            className="min-h-[300px] flex-1 resize-none rounded-md border border-line bg-bg px-3 py-2 font-mono text-[13px] leading-relaxed outline-none focus:border-ochre"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 md:px-6">
        <p className="min-w-0 flex-1 truncate text-xs">{msg && <span className={msg.ok ? "text-sage" : "text-danger"}>{msg.text}</span>}</p>
        {sel && (
          <button onClick={remove} className="rounded-md border border-line px-3 py-2 text-sm text-ink-muted hover:text-danger">
            {t("delete")}
          </button>
        )}
        <button onClick={save} disabled={busy || !dirty || raw.trim().length < 10 || name.trim().length < 2} className="rounded-md bg-accent px-4 py-2 text-sm text-accent-ink disabled:opacity-40">
          {busy ? t("saving") : t("save")}
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-line px-3 py-2">
      <span>
        <span className="block text-sm">{label}</span>
        <span className="block text-[11px] text-ink-muted">{hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-ochre ${
          checked ? "bg-sage" : "bg-line"
        }`}
      >
        <span className={`absolute top-0.5 size-4 rounded-full bg-paper transition-all ${checked ? "left-[18px]" : "left-0.5"}`} />
      </span>
    </label>
  );
}

/** Belge sürükle-bırak: ajanın kişisel kütüphanesi (data/library/<ajan>/) */
function Library({ agentId, agentName }: { agentId: string; agentName: string }) {
  const [docs, setDocs] = useState<LibraryDoc[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const t = useTranslations("agentStudio");

  const load = useCallback(() => {
    api<{ docs: LibraryDoc[] }>(`/api/library?agentId=${encodeURIComponent(agentId)}`)
      .then((d) => setDocs(d.docs))
      .catch((e) => setError(e.message));
  }, [agentId]);
  useEffect(load, [load]);

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("agentId", agentId);
    list.forEach((f) => fd.append("files", f));
    try {
      await api("/api/library", { method: "POST", body: fd });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="text-xs text-ink-muted">{t("docsTitle", { name: agentName })}</p>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          upload(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        className={`mt-1 cursor-pointer rounded-md border-2 border-dashed px-3 py-5 text-center text-sm transition-colors ${
          over ? "border-ochre bg-ochre/10 text-ink" : "border-line text-ink-muted hover:border-ink-muted"
        }`}
      >
        {busy ? t("uploading") : t("dropHint")}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.md,.markdown,.txt"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) upload(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      {docs.length > 0 && (
        <ul className="mt-2 space-y-1">
          {docs.map((d) => (
            <li key={d.id} className="flex items-baseline justify-between gap-2 rounded-md bg-bg/60 px-2.5 py-1.5 text-xs">
              <span className="truncate text-ink">{d.title}</span>
              <span className="shrink-0 text-ink-muted">{d.mimeType === "application/pdf" ? "PDF" : t("text")}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-[11px] leading-snug text-ink-muted">
        {t("docsFolder")}
      </p>
    </div>
  );
}

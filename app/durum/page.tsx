/**
 * Sistem durumu paneli (/durum): veritabanı, config ve MCP teşhisi.
 * 
 */
import { eq } from "drizzle-orm";
import { bootstrap } from "@/lib/bootstrap";
import { getDb, schema } from "@/lib/db";
import { tableCounts } from "@/lib/config/seed";
import { missingEnvFor } from "@/lib/config/loader";

export const dynamic = "force-dynamic";

const TIER_LABEL: Record<string, string> = {
  tier_auteur: "Derin",
  tier_balanced: "Dengeli",
  tier_fast: "Hızlı",
};

const TABLE_LABEL: Record<string, string> = {
  workspaces: "Çalışma alanları",
  projects: "Projeler",
  agents: "Ajanlar",
  tasks: "Görevler",
  messages: "Mesajlar",
  approvals: "Onaylar",
  taste_feedback: "Zevk geri bildirimi",
  memory_docs: "Hafıza belgeleri",
  showcase_exports: "Vitrin paketleri",
};

export default function Durum() {
  const state = bootstrap();

  if (!state.ok) {
    return (
      <main className="mx-auto max-w-3xl p-10">
        <h1 className="font-serif text-3xl">Stüdyo OS başlatılamadı</h1>
        <p className="mt-4 text-ink/70">
          Aşağıdaki sorunu düzeltip sayfayı yenile. Verilerin <code>data/</code> klasöründe güvende.
        </p>
        <pre className="mt-6 whitespace-pre-wrap rounded border border-accent/40 bg-black/30 p-4 text-sm text-accent">
          {state.error}
        </pre>
      </main>
    );
  }

  const { config } = state.result;
  const db = getDb();
  const agents = db.select().from(schema.agents).where(eq(schema.agents.isActive, true)).all();
  const counts = tableCounts();
  const manifestoTitle = config.manifesto.split("\n").find((l) => l.startsWith("# "))?.slice(2) ?? "Manifesto";

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line/15 pb-6">
        <div>
          <a href="/" className="text-xs uppercase tracking-[0.3em] text-accent">← Atölyeye dön · Sistem durumu</a>
          <h1 className="mt-2 font-serif text-4xl">{config.agents.studio_name}</h1>
        </div>
        <div className="text-right text-sm text-ink/60">
          <p>
            Varsayılan mod: <span className="text-ink">{config.agents.default_mode === "AUTEUR" ? "Auteur (Derinlik)" : "Yayın (Ritim)"}</span>
          </p>
          <p>Gatekeeper eşiği: {config.agents.gatekeeper_max_revisions}. revizyon</p>
        </div>
      </header>

      <section className="mt-8 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Object.entries(counts).map(([t, n]) => (
          <div key={t} className="rounded border border-line/10 bg-white/[0.03] p-3">
            <p className="text-2xl tabular-nums">{n}</p>
            <p className="text-xs text-ink/60">{TABLE_LABEL[t] ?? t}</p>
          </div>
        ))}
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-2xl">Odalar ve ajanlar</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {config.agents.departments.map((d) => (
            <div key={d.id} className="rounded border border-line/10 p-4">
              <p className="text-xs text-ink/50">{d.floor === 2 ? "Üst kat" : "Zemin kat"}</p>
              <h3 className="font-serif text-lg">{d.name}</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {agents
                  .filter((a) => a.department === d.id)
                  .map((a) => (
                    <li key={a.id} className="flex items-baseline justify-between gap-2">
                      <span>
                        {a.name}
                        <span className="block text-xs text-ink/50">@{a.id}</span>
                      </span>
                      <span className="shrink-0 rounded-full border border-line/20 px-2 text-xs text-ink/70">
                        {TIER_LABEL[a.modelTier]}
                        {a.requiresApproval ? " · onaylı" : ""}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10 grid gap-8 lg:grid-cols-2">
        <div>
          <h2 className="font-serif text-2xl">MCP bağlantıları</h2>
          <p className="mt-1 text-sm text-ink/50">Yapılandırma durumu. Canlı bağlantılar Faz 4&apos;te kurulacak.</p>
          <ul className="mt-4 divide-y divide-line/10 text-sm">
            {Object.entries(config.mcp.mcpServers).map(([name, s]) => {
              const missing = missingEnvFor(s);
              return (
                <li key={name} className="flex items-center justify-between py-2">
                  <span>
                    {name} <span className="text-ink/40">({s.type})</span>
                  </span>
                  <span className={!s.enabled ? "text-ink/40" : missing.length ? "text-accent" : "text-emerald-400"}>
                    {!s.enabled ? "Kapalı" : missing.length ? `Anahtar eksik: ${missing.join(", ")}` : "Hazır"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <h2 className="font-serif text-2xl">Hafıza · Katman 1</h2>
          <p className="mt-1 text-sm text-ink/50">config/manifesto.md — tüm ajanların ortak anayasası.</p>
          <div className="mt-4 rounded border border-line/10 bg-white/[0.03] p-4">
            <p className="font-serif text-lg">{manifestoTitle}</p>
            <p className="mt-2 text-sm text-ink/60">
              {config.manifesto.length.toLocaleString("tr-TR")} karakter · veritabanına işlendi
            </p>
          </div>
        </div>
      </section>

      <footer className="mt-12 border-t border-line/10 pt-4 text-xs text-ink/40">
        Veriler: <code>data/studyo.db</code> · Son başlatma: {new Date(state.at).toLocaleString("tr-TR")}
      </footer>
    </main>
  );
}

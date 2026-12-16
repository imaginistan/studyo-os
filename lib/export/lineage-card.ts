/**
 * Yaratım Şeceresi Kartı — Dramaturji ve Mücadele Haritası.
 * Eserin tohumdan mühre nasıl dönüştüğünü dikey bir zaman çizelgesiyle gösteren,
 * paylaşmaya hazır 1080×1350 (4:5) kart: PNG (sosyal medya) + PDF (festival / sunum dosyası).
 */
import fs from "node:fs";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { UserError } from "@/lib/studio/service";
import { listLineage, parseAntithesis, type LineageRow } from "@/lib/studio/lineage";
import type { ProjectMaterial } from "./content";
import { result, today, workDir, type ExportOpts, type ExportResult } from "./common";
import { findBrowser, htmlToPdf, htmlToPng } from "./pdf";
import { C, esc, fontFaces } from "./templates";

type Kind = LineageRow["kind"];
interface Step {
  kind: Kind;
  title: string;
  content: string;
  meta?: Record<string, unknown> | null;
  at: string;
}
interface Story {
  taskId: string;
  title: string;
  agent: string;
  sealed: boolean;
  steps: Step[];
}

const W = 1080;
const H = 1350;

/* ---------------- malzeme ---------------- */

/** Şecere tablosu boşsa (eski işler) sohbet ve görev kayıtlarından aynı hikâyeyi çıkarır. */
function derive(projectId: string, taskId: string): Step[] {
  const d = getDb();
  const t = d.select().from(schema.tasks).where(eq(schema.tasks.id, taskId)).get();
  if (!t) return [];
  const o = (t.outputJson ?? {}) as { brief?: string; versions?: { content: string; model: string; at: string }[]; sealedAt?: string; lockedBy?: string };
  const steps: Step[] = [{ kind: "seed", title: t.title, content: o.brief || t.title, at: t.createdAt }];
  const msgs = d
    .select()
    .from(schema.messages)
    .where(and(eq(schema.messages.projectId, projectId)))
    .orderBy(asc(schema.messages.createdAt))
    .all();
  for (const m of msgs) {
    const a = (m.attachmentsJson ?? {}) as {
      taskId?: string | null;
      stage?: string;
      card?: { no: number; kart: string } | null;
      kind?: string;
      chosen?: string | null;
      options?: { key: string; label: string; summary: string }[];
    };
    if (a.taskId !== taskId) continue;
    if (a.stage === "tez") steps.push({ kind: "thesis", title: "Tez", content: m.content, at: m.createdAt });
    if (a.stage === "antitez") {
      const pa = parseAntithesis(m.content);
      for (const c of pa.cliches) steps.push({ kind: "cliche", title: "Elenen klişe", content: c, at: m.createdAt });
      if (a.card) steps.push({ kind: "constraint", title: `Kısıt kartı №${a.card.no}`, content: a.card.kart, meta: { no: a.card.no }, at: m.createdAt });
      if (pa.question) steps.push({ kind: "question", title: "Danışmanın sorusu", content: pa.question, at: m.createdAt });
    }
    if (a.stage === "sentez") steps.push({ kind: "synthesis", title: "Sentez", content: m.content, at: m.createdAt });
    if (a.kind === "mutations" && a.chosen && a.options) {
      const pick = a.options.find((x) => x.key === a.chosen);
      if (pick)
        steps.push({
          kind: "mutation",
          title: `Mutasyon kararı · ${pick.label}`,
          content: pick.summary,
          meta: { label: pick.label, left: a.options.filter((x) => x.key !== a.chosen) },
          at: m.createdAt,
        });
    }
    if (a.kind === "edited") steps.push({ kind: "edit", title: "Kurucu düzeltmesi", content: m.content, at: m.createdAt });
  }
  if (o.sealedAt)
    steps.push({
      kind: "sealed",
      title: "Mühür",
      content: o.lockedBy === "gatekeeper" ? "Yapımcı önerisiyle kilitlendi." : "Kurucu onayladı ve mühürledi.",
      meta: { versions: o.versions?.length ?? 1 },
      at: o.sealedAt,
    });
  return steps;
}

function stories(projectId: string): Story[] {
  const d = getDb();
  const agents = new Map(d.select({ id: schema.agents.id, name: schema.agents.name }).from(schema.agents).all().map((a) => [a.id, a.name]));
  const tasks = d.select().from(schema.tasks).where(eq(schema.tasks.projectId, projectId)).orderBy(asc(schema.tasks.createdAt)).all();
  const rows = listLineage(projectId);
  const out: Story[] = [];
  for (const t of tasks) {
    const own = rows.filter((r) => r.taskId === t.id);
    const steps: Step[] = own.length
      ? own.map((r) => ({ kind: r.kind, title: r.title ?? "", content: r.content, meta: r.metaJson, at: r.createdAt }))
      : derive(projectId, t.id);
    const sealed = !!(t.outputJson as { sealedAt?: string } | null)?.sealedAt;
    // Yalnızca gerçekten dönüşmüş işler şecereye girer
    if (steps.filter((s) => s.kind !== "seed").length < 1) continue;
    out.push({ taskId: t.id, title: t.title, agent: agents.get(t.assignedAgentId ?? "") ?? "Stüdyo", sealed, steps });
  }
  // En zengin hikâye önce (mühürlü olan öne geçer)
  const score = (s: Story) => new Set(s.steps.map((x) => x.kind)).size * 10 + s.steps.length + (s.sealed ? 25 : 0);
  return out.sort((a, b) => score(b) - score(a));
}

/* ---------------- metin yardımcıları ---------------- */

/** Kod bloklarını (senaryo, ses, görsel istemleri) ve Markdown süslerini atıp ilk anlamlı cümleleri verir. */
function prose(s: string, max: number): string {
  const t = s
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^#{1,6}\s+.*$/gm, " ")
    .replace(/\*\*(Yaklaşım|Ne değişti|Not|Danışman için not)\s*:?\*\*\s*:?/gi, "")
    .replace(/^(Yaklaşım|Ne değişti)\s*:\s*/gim, "")
    .replace(/[*_`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > max * 0.5 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
}
const short = (s: string, n: number) => prose(s, n);

/* ---------------- kart ---------------- */

const LABEL: Partial<Record<Kind, string>> = {
  seed: "Tohum",
  thesis: "Tez",
  cliche: "Elenen klişeler",
  constraint: "Kısıt kartı",
  question: "Danışmanın sorusu",
  synthesis: "Sentez",
  mutation: "Mutasyon kararı",
  edit: "Kurucu düzeltmesi",
  revision: "Revizyon",
  rejected: "Red",
  sealed: "Mühür",
  reader_note: "Okuyucu notu",
};

const dateTr = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? "" : d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
};

/** Kartın satırları: aynı türden ardışık adımları tek düğümde toplar, dar alana sığacak kadar kısaltır. */
function nodes(s: Story): string[] {
  const by = (k: Kind) => s.steps.filter((x) => x.kind === k);
  const html: string[] = [];
  const node = (k: Kind, inner: string, cls = "") =>
    html.push(`<li class="n ${k} ${cls}"><span class="dot"></span><div class="lbl">${esc(LABEL[k] ?? k)}</div>${inner}</li>`);

  const seed = by("seed")[0];
  if (seed) node("seed", `<p class="quote">“${esc(short(seed.content, 170))}”</p>`);
  const thesis = by("thesis")[0];
  if (thesis) node("thesis", `<p>${esc(short(thesis.content, 150))}</p>`);
  const cl = by("cliche").slice(0, 3);
  if (cl.length)
    node(
      "cliche",
      `<ul class="struck">${cl.map((c) => `<li><s>${esc(short(c.content.replace(/^"?(.+?)"?\s*(tek başına|asıl|sorun).*$/i, "$1"), 92))}</s></li>`).join("")}</ul>`,
    );
  const card = by("constraint")[0];
  if (card)
    node(
      "constraint",
      `<div class="card"><span class="no">№${esc(String((card.meta as { no?: number } | null)?.no ?? ""))}</span><p>${esc(short(card.content, 150))}</p></div>`,
    );
  const syn = by("synthesis").at(-1);
  if (syn) node("synthesis", `<p>${esc(short(syn.content, 165))}</p>`);
  const mut = by("mutation").at(-1);
  if (mut) {
    const m = (mut.meta ?? {}) as { label?: string; left?: { label: string }[] };
    node(
      "mutation",
      `<p class="pick"><b>${esc(m.label ?? mut.title.replace(/^.*·\s*/, ""))}</b>${m.left?.length ? ` <span class="left">${m.left.map((l) => `<s>${esc(l.label)}</s>`).join(" ")}</span>` : ""}</p><p class="small">${esc(short(mut.content, 110))}</p>`,
    );
  }
  const ed = by("edit").at(-1);
  if (ed) node("edit", `<p class="small">Ajanın yazdığı hâl, kurucunun eliyle düzeltildi.</p>`);
  const revs = by("revision").length;
  if (revs) node("revision", `<p class="small">${revs} kez geri gönderildi${by("revision").at(-1)?.content ? `: “${esc(short(by("revision").at(-1)!.content, 90))}”` : ""}</p>`);
  const sealed = by("sealed").at(-1);
  if (sealed) {
    const v = (sealed.meta as { versions?: number } | null)?.versions;
    node("sealed", `<p>${esc(dateTr(sealed.at))}${v ? ` · ${v}. versiyonda` : ""}</p>`, "last");
  }
  return html;
}

/** Görev başlığı çoğu zaman kurucunun isteğidir; kart için kısa, okunur bir başlık. */
function heading(t: string): string {
  let h = t.replace(/^(kısa\s+)?(bir\s+)?(sahne|sinopsis|metin|yazı|senaryo)\s+yaz\s*(\([^)]*\))?\s*:\s*/i, "").trim();
  if (!h) h = t;
  h = h.charAt(0).toLocaleUpperCase("tr-TR") + h.slice(1);
  if (h.length <= 64) return h;
  const cut = h.slice(0, 64);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[,;:\s]+$/, "")}…`;
}

function cardHtml(p: ProjectMaterial["project"], s: Story, o: ExportOpts, standalone = true): string {
  const counts = {
    cliche: s.steps.filter((x) => x.kind === "cliche").length,
    card: s.steps.some((x) => x.kind === "constraint"),
    mutation: s.steps.some((x) => x.kind === "mutation"),
    turns: s.steps.filter((x) => ["thesis", "synthesis", "edit", "revision", "mutation"].includes(x.kind)).length,
  };
  const stats = [
    counts.turns ? `${counts.turns} dönüşüm` : "",
    counts.cliche ? `${counts.cliche} klişe elendi` : "",
    counts.card ? "1 kısıt kartı" : "",
    counts.mutation ? "3 evrenden 1 seçim" : "",
  ].filter(Boolean);
  const body = `<article class="sheet">
  <header>
    <div class="kicker">Yaratım Şeceresi <span>· dramaturji ve mücadele haritası</span></div>
    <h1 class="${heading(s.title).length > 38 ? "uzun" : ""}">${esc(heading(s.title))}</h1>
    <p class="by">${esc(p.title)} · ${esc(s.agent)} · ${p.mode === "AUTEUR" ? "Auteur" : "Yayın"}</p>
  </header>
  <ol class="tl">${nodes(s).join("")}</ol>
  <div class="bosluk"></div>
  <footer>
    <p class="stats">${stats.map((x) => `<b>${esc(x)}</b>`).join("<i>·</i>")}</p>
    ${o.signature ? `<p class="imza"><span class="seal"></span><span><em>Stüdyo OS ile üretildi</em><small>başyaratıcılar Esat Kaya &amp; Ahmet Argiş</small><small>${esc(today())}</small></span></p>` : `<p class="imza"><small>${esc(today())}</small></p>`}
  </footer>
</article>`;
  if (!standalone) return body;
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>Yaratım Şeceresi · ${esc(s.title)}</title><style>${fontFaces()}${CSS}</style></head><body>${body}</body></html>`;
}

const CSS = `
@page{size:${W}px ${H}px;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#2a2420;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{width:${W}px;height:${H}px;overflow:hidden;position:relative;break-after:page;
  background:radial-gradient(120% 80% at 20% 0%,#f8f1e4 0%,${C.paper} 45%,#e9dcc5 100%);
  color:${C.ink};font-family:"Source Sans 3",Arial,sans-serif;padding:84px 92px 70px;display:flex;flex-direction:column}
.sheet:last-child{break-after:auto}
.sheet::before{content:"";position:absolute;inset:26px;border:1.5px solid ${C.line};pointer-events:none}
.sheet::after{content:"";position:absolute;inset:0;opacity:.18;pointer-events:none;
  background-image:repeating-linear-gradient(0deg,rgba(80,60,40,.05) 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,rgba(80,60,40,.04) 0 1px,transparent 1px 4px)}
header{position:relative;z-index:1}
.kicker{font:700 17px "Source Sans 3",Arial,sans-serif;letter-spacing:.28em;text-transform:uppercase;color:${C.rust}}
.kicker span{letter-spacing:.08em;text-transform:none;font-weight:500;color:${C.muted};font-style:italic;font-family:"Fraunces",Georgia,serif;font-size:19px}
h1.uzun{font-size:44px;line-height:1.08}
h1{font-family:"Fraunces",Georgia,serif;font-weight:560;font-size:58px;line-height:1.02;letter-spacing:-.02em;margin:18px 0 12px;max-width:860px}
.by{margin:0;font-size:21px;color:${C.muted};letter-spacing:.02em}
.bosluk{flex:1}
.tl{list-style:none;margin:40px 0 0;padding:0 0 0 54px;position:relative;z-index:1}
.tl::before{content:"";position:absolute;left:13px;top:10px;bottom:52px;width:2px;background:linear-gradient(${C.ochre},${C.rust})}
.n{position:relative;margin:0 0 24px}
.n .dot{position:absolute;left:-49px;top:5px;width:18px;height:18px;border-radius:50%;background:${C.paper};border:3px solid ${C.ochre}}
.n.cliche .dot,.n.rejected .dot{border-color:${C.rust}}
.n.sealed .dot{width:30px;height:30px;left:-55px;top:-1px;border:0;background:radial-gradient(circle at 35% 35%,#c4573d,${C.rust} 55%,#7d2c1b);box-shadow:0 2px 6px rgba(80,30,10,.35)}
.lbl{font:700 15px "Source Sans 3",Arial,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:${C.ochre};margin-bottom:5px}
.n.cliche .lbl,.n.sealed .lbl{color:${C.rust}}
.n p{margin:0;font-family:"Fraunces",Georgia,serif;font-size:23px;line-height:1.32}
.n p.quote{font-style:italic;font-size:25px}
.n p.small{font-family:"Source Sans 3",Arial,sans-serif;font-size:19px;color:${C.muted};margin-top:3px}
.struck{margin:0;padding:0;list-style:none}
.struck li{font-family:"Fraunces",Georgia,serif;font-size:20px;line-height:1.3;color:${C.muted};margin:2px 0}
.struck s{text-decoration-color:${C.rust};text-decoration-thickness:2px}
.card{background:#fbf6ec;border:1px solid ${C.line};box-shadow:0 6px 14px rgba(70,50,30,.16);padding:14px 74px 16px 20px;transform:rotate(-.8deg);max-width:820px;position:relative}
.card .no{position:absolute;right:16px;top:8px;font:600 24px "Caveat",cursive;color:${C.rust}}
.card p{font-size:22px}
.pick b{font-weight:600}
.pick .left{font-family:"Source Sans 3",Arial,sans-serif;font-size:18px;color:${C.muted};margin-left:8px}
.pick .left s{margin-right:10px;text-decoration-color:${C.rust}}
footer{position:relative;z-index:1;display:flex;align-items:flex-end;justify-content:space-between;gap:24px;border-top:1.5px solid ${C.ink};padding-top:16px}
.stats{margin:0;font:600 15px "Source Sans 3",Arial,sans-serif;letter-spacing:.1em;max-width:560px;line-height:1.6;text-transform:uppercase;color:${C.ink}}
.stats i{font-style:normal;color:${C.ochre};margin:0 8px}
.stats b{white-space:nowrap;font-weight:600}
.imza{margin:0;display:flex;align-items:center;gap:12px;text-align:right}
.imza .seal{width:34px;height:34px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#c4573d,${C.rust} 55%,#7d2c1b)}
.imza em{display:block;font-family:"Fraunces",Georgia,serif;font-size:21px;color:${C.ink}}
.imza small{display:block;font-size:14px;color:${C.muted};letter-spacing:.04em;white-space:nowrap}
`;

export async function exportLineage(mat: ProjectMaterial, o: ExportOpts): Promise<ExportResult> {
  const all = stories(mat.project.id);
  if (!all.length)
    throw new UserError(
      "Bu projede henüz şecereye girecek bir dönüşüm yok. Bir ajana iş ver; Auteur modunda Tez → Antitez → Sentez, mutasyon seçimi ya da Onay Merkezi kararları şecereyi doldurur.",
    );
  const dir = workDir(mat, "secere");
  const top = all[0];
  // Kart tek sayfaya sığmazsa diye adım sayısı zaten kısaltılıyor; PNG ana kart, PDF tüm eserler
  const cardFile = path.join(dir, "secere-karti.html");
  fs.writeFileSync(cardFile, cardHtml(mat.project, top, o));
  const pdfHtml = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>Yaratım Şeceresi · ${esc(mat.project.title)}</title><style>${fontFaces()}${CSS}</style></head><body>${all
    .slice(0, 12)
    .map((s) => cardHtml(mat.project, s, o, false))
    .join("")}</body></html>`;
  const pdfSrc = path.join(dir, "yaratim-seceresi.html");
  fs.writeFileSync(pdfSrc, pdfHtml);

  if (!findBrowser())
    return result(dir, "secere-karti.html", "Chrome / Edge bulunamadığı için kart HTML olarak verildi: tarayıcıda açıp Yazdır → PDF ya da ekran görüntüsü alabilirsin.");
  const png = await htmlToPng(cardFile, path.join(dir, "secere-karti.png"), W, H);
  const pdf = await htmlToPdf(pdfSrc, path.join(dir, "yaratim-seceresi.pdf"));
  if (png) fs.rmSync(cardFile, { force: true });
  if (pdf) fs.rmSync(pdfSrc, { force: true });
  const main = png ? "secere-karti.png" : pdf ? "yaratim-seceresi.pdf" : "secere-karti.html";
  const r = result(dir, main, `“${top.title}” kartı 1080×1350 (Instagram 4:5).${all.length > 1 ? ` PDF'te ${Math.min(all.length, 12)} eserin şeceresi var.` : ""}`);
  if (png && pdf) r.extra = [result(dir, "yaratim-seceresi.pdf")];
  return r;
}

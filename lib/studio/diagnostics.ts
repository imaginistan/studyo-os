/**
 * Teknik Servis & Güvenlik Denetimi.
 *
 * Bu kontroller bilerek modelsiz (deterministik) çalışır: model bağlantısı bozukken de
 * Teknik Servis Şefi ve Güvenlik Denetçisi cevap verebilsin diye.
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { bootstrap } from "@/lib/bootstrap";
import { gate } from "@/lib/studio/gate";
import { DATA_DIR, ROOT, paths } from "@/lib/paths";
import { missingEnvFor, resolveMcpServer } from "@/lib/config/loader";
import { PROVIDER_INFO, PROVIDERS, envValue, readSettings, type ProviderId } from "@/lib/llm/settings";
import { listProviderModels, localQueueLength, ollamaUrl, probeOllama } from "@/lib/llm/router";

const run = promisify(execFile);

export const TECH_ID = "tech_support";
export const SECURITY_ID = "security_auditor";

export type CheckStatus = "ok" | "warn" | "fail" | "info";
export interface CheckItem {
  area: string;
  status: CheckStatus;
  title: string;
  detail?: string;
  fix?: string;
}
export interface Report {
  kind: "service" | "security";
  at: string;
  items: CheckItem[];
}

/* ---------------- Teknik Servis ---------------- */

async function checkOllama(items: CheckItem[]) {
  const url = ollamaUrl();
  if (!readSettings().ollamaEnabled) {
    items.push({
      area: "Yerel model",
      status: "warn",
      title: "Yerel model (Ollama) Ayarlar'dan kapatılmış.",
      fix: "Ayarlar → \"Yerel modeli (Ollama) kullan\" kutusunu işaretle.",
    });
    return;
  }
  let version = "";
  try {
    const r = await fetch(`${url}/api/version`, { signal: AbortSignal.timeout(2500), cache: "no-store" });
    version = ((await r.json()) as { version?: string }).version ?? "";
  } catch {
    items.push({
      area: "Yerel model",
      status: "warn",
      title: `Ollama'ya ulaşılamadı (${url}).`,
      detail: "Yerel model kullanmıyorsan sorun değil; bulut anahtarlarıyla devam edilir.",
      fix: "Ollama'yı aç (terminalde `ollama serve` ya da uygulamayı başlat). Kapalı kalacaksa Ayarlar'dan bir bulut anahtarı ekle.",
    });
    return;
  }
  const probe = await probeOllama(true);
  if (!probe.ok) {
    items.push({
      area: "Yerel model",
      status: "fail",
      title: `Ollama açık (sürüm ${version}) ama kurulu sohbet modeli yok.`,
      fix: "Terminalde bir model indir, ör. `ollama pull gemma4:e4b` ya da `ollama pull qwen3:8b`.",
    });
    return;
  }
  items.push({ area: "Yerel model", status: "ok", title: `Ollama çalışıyor (sürüm ${version}).`, detail: `Kurulu modeller: ${probe.models.join(", ")}` });

  // Yüklü model nerede çalışıyor? Ekran kartında değilse yanıtlar çok yavaşlar.
  try {
    const r = await fetch(`${url}/api/ps`, { signal: AbortSignal.timeout(2500), cache: "no-store" });
    const ps = (await r.json()) as { models?: { name: string; size: number; size_vram: number; context_length?: number }[] };
    for (const m of ps.models ?? []) {
      const share = m.size ? m.size_vram / m.size : 0;
      if (share < 0.5)
        items.push({
          area: "Yerel model",
          status: "warn",
          title: `${m.name} ekran kartında değil, işlemcide çalışıyor (%${Math.round(share * 100)} GPU).`,
          detail: "Bu durumda tek bir yanıt birkaç dakika sürebilir; ajanlar sırayla çalışır.",
          fix:
            "Ollama ekran kartını kullanamıyor. AMD/Intel dahili kartlarda Ollama servisinde OLLAMA_VULKAN=1 açık ve ekran kartı sürücüsü (Mesa/Vulkan) kurulu olmalı; " +
            "olmuyorsa Ayarlar'da yerel düşünmeyi kapalı tut ya da uzun işler için bir bulut anahtarı ekle.",
        });
      else items.push({ area: "Yerel model", status: "ok", title: `${m.name} ekran kartında çalışıyor (%${Math.round(share * 100)} GPU).` });
      if (m.context_length && m.context_length > 32768)
        items.push({
          area: "Yerel model",
          status: "info",
          title: `Bağlam penceresi ${m.context_length.toLocaleString("tr-TR")} token.`,
          detail: "Büyük bağlam bellek tüketir ve yavaşlatabilir. Bellek darsa OLLAMA_CONTEXT_LENGTH=16384 yeterli olur.",
        });
    }
  } catch {
    /* /api/ps eski sürümlerde yok */
  }
  const q = localQueueLength();
  items.push({
    area: "Yerel model",
    status: q.waiting > 2 ? "warn" : "info",
    title: q.active || q.waiting ? `Yerel model sırası: ${q.active} çalışıyor, ${q.waiting} bekliyor.` : "Yerel model sırası boş.",
    detail: readSettings().ollamaThinking
      ? "Yerel düşünme AÇIK: yanıtlar daha derin ama zayıf donanımda dakikalar sürer."
      : "Yerel düşünme kapalı: yanıtlar hızlı gelir.",
  });
}

async function checkCustom(items: CheckItem[]) {
  const base = envValue("CUSTOM_LLM_BASE_URL");
  if (!base) return;
  try {
    const models = await listProviderModels("custom");
    const wanted = readSettings().models.custom.tier_balanced;
    const missing = wanted && models.length && !models.includes(wanted);
    items.push({
      area: "Model bağlantısı",
      status: missing ? "warn" : "ok",
      title: `OpenAI uyumlu uç nokta yanıt veriyor (${base}).`,
      detail: missing ? `Seçili model (${wanted}) uç noktanın listesinde görünmüyor.` : undefined,
      fix: missing ? "Ayarlar → Model Bağlantısı → \"Bağlantıyı test et\" ile listeden bir model seç." : undefined,
    });
  } catch (e) {
    items.push({
      area: "Model bağlantısı",
      status: "fail",
      title: `OpenAI uyumlu uç noktaya ulaşılamadı (${base}).`,
      detail: (e as Error).message,
      fix: "Ayarlar → Model Bağlantısı'ndan adresi kontrol et ya da Ollama ile devam et.",
    });
  }
}

async function checkCloud(items: CheckItem[]) {
  await checkCustom(items);
  const cloud = PROVIDERS.filter((p) => p !== "ollama" && p !== "custom") as ProviderId[];
  const configured = cloud.filter((p) => envValue(PROVIDER_INFO[p].envKey));
  if (!configured.length) {
    items.push({
      area: "Bulut modeller",
      status: "info",
      title: "Bulut anahtarı girilmemiş.",
      detail: "Daha güçlü yanıtlar için (ya da yerel model kapalıyken çalışmak için) Ayarlar'dan Claude, Gemini veya OpenRouter anahtarı ekleyebilirsin.",
    });
    return;
  }
  await Promise.all(
    configured.map(async (p) => {
      try {
        const models = await listProviderModels(p);
        const wanted = Object.values(readSettings().models[p]).filter(Boolean);
        const missing = p === "openrouter" ? [] : wanted.filter((w) => !models.includes(w));
        items.push({
          area: "Bulut modeller",
          status: missing.length ? "warn" : "ok",
          title: `${PROVIDER_INFO[p].label}: anahtar geçerli.`,
          detail: missing.length ? `Ayarlardaki şu modeller sağlayıcı listesinde yok: ${missing.join(", ")}` : undefined,
          fix: missing.length ? "Ayarlar → bu sağlayıcı → \"Modelleri getir\" ile güncel bir model seç." : undefined,
        });
      } catch (e) {
        items.push({
          area: "Bulut modeller",
          status: "fail",
          title: `${PROVIDER_INFO[p].label}: bağlantı başarısız.`,
          detail: (e as Error).message,
          fix: "Ayarlar'dan anahtarı yeniden gir ya da internet bağlantını kontrol et.",
        });
      }
    }),
  );
}

async function onPath(cmd: string): Promise<boolean> {
  try {
    await run(process.platform === "win32" ? "where" : "which", [cmd], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

async function checkMcp(items: CheckItem[]) {
  const s = bootstrap();
  if (!s.ok) return;
  const servers = Object.entries(s.result.config.mcp.mcpServers);
  for (const [name, raw] of servers) {
    if (!raw.enabled) continue;
    const missing = missingEnvFor(raw);
    const srv = resolveMcpServer(raw);
    if (missing.length) {
      items.push({
        area: "MCP araçları",
        status: "warn",
        title: `${name}: eksik ortam değişkeni (${missing.join(", ")}).`,
        fix: "Anahtarı .env.local dosyasına ekle; eklenmezse bu araç kullanılamaz, sistem çalışmaya devam eder.",
      });
      continue;
    }
    if (srv.type === "stdio") {
      const ok = srv.command ? await onPath(srv.command) : false;
      items.push({
        area: "MCP araçları",
        status: ok ? "ok" : "warn",
        title: ok ? `${name}: çalıştırıcı hazır (${srv.command}).` : `${name}: "${srv.command}" bu bilgisayarda bulunamadı.`,
        fix: ok ? undefined : srv.command === "uvx" ? "uv kur (docs.astral.sh/uv) ya da bu aracı kapalı tut." : "Node.js / ilgili aracı kur ya da aracı mcp-config.json'da kapat.",
      });
    } else if (srv.type === "http" || srv.type === "sse") {
      const url = srv.url ?? "";
      try {
        await fetch(url, { method: "GET", signal: AbortSignal.timeout(2500), cache: "no-store" });
        items.push({ area: "MCP araçları", status: "ok", title: `${name}: sunucu yanıt veriyor.` });
      } catch {
        const local = /127\.0\.0\.1|localhost/.test(url);
        items.push({
          area: "MCP araçları",
          status: "warn",
          title: `${name}: sunucuya ulaşılamadı.`,
          detail: local ? "Yerel servis kapalı görünüyor." : "İnternet ya da servis erişilemiyor.",
          fix: local ? "Servisi başlat; kapalıyken Hafif Mod / Bulut API ile devam edilir." : "Bağlantını kontrol et; araç gerekmiyorsa kapatabilirsin.",
        });
      }
    } else {
      items.push({ area: "MCP araçları", status: "info", title: `${name}: stüdyonun iç aracı (Faz 4'te bağlanacak).` });
    }
  }
}

function checkStorage(items: CheckItem[]) {
  try {
    const row = getDb().get<{ quick_check: string }>(sql`pragma quick_check`);
    const r = row?.quick_check;
    items.push({
      area: "Depolama",
      status: r === "ok" ? "ok" : "fail",
      title: r === "ok" ? "Veritabanı sağlam." : "Veritabanında bozulma işareti var.",
      fix: r === "ok" ? undefined : "data/studyo.db dosyasının bir yedeğini al ve Teknik Servis'e bu raporu göster.",
    });
  } catch (e) {
    items.push({ area: "Depolama", status: "fail", title: "Veritabanı okunamadı.", detail: (e as Error).message });
  }
  try {
    fs.accessSync(DATA_DIR, fs.constants.W_OK);
    const st = fs.statfsSync(DATA_DIR);
    const freeGb = (st.bavail * st.bsize) / 1024 ** 3;
    items.push({
      area: "Depolama",
      status: freeGb < 1 ? "warn" : "ok",
      title: `Veri klasörü yazılabilir; ${freeGb.toFixed(1)} GB boş alan.`,
      fix: freeGb < 1 ? "USB/diskte yer aç; medya üretimi (Faz 4) çok yer tutar." : undefined,
    });
  } catch {
    items.push({ area: "Depolama", status: "fail", title: "Veri klasörüne yazılamıyor.", fix: "USB salt okunur mu? Klasör izinlerini kontrol et." });
  }
}

export async function serviceReport(): Promise<Report> {
  const items: CheckItem[] = [];
  await Promise.all([checkOllama(items), checkCloud(items), checkMcp(items)]);
  checkStorage(items);
  const order = ["Yerel model", "Bulut modeller", "MCP araçları", "Depolama"];
  items.sort((a, b) => order.indexOf(a.area) - order.indexOf(b.area));
  return { kind: "service", at: new Date().toISOString(), items };
}

/* ---------------- Güvenlik Denetçisi ---------------- */

const KEY_PATTERNS: [RegExp, string][] = [
  [/sk-ant-[A-Za-z0-9_-]{20,}/, "Anthropic"],
  [/sk-or-v1-[A-Za-z0-9]{20,}/, "OpenRouter"],
  [/AIza[0-9A-Za-z_-]{30,}/, "Google"],
  [/sk-(proj-)?[A-Za-z0-9]{32,}/, "OpenAI"],
  [/\bfal_[A-Za-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{32}/, "fal.ai"],
];

function scanForKeys(label: string, text: string): string | null {
  for (const [re, who] of KEY_PATTERNS) if (re.test(text)) return `${label} içinde ${who} anahtarına benzeyen bir değer var`;
  return null;
}

/** Riskli MCP araçları: dosya sistemi, kabuk, ücretli üretim. */
const RISKY: Record<string, string> = {
  filesystem: "dosya okuma/yazma",
  blender: "yerel uygulama denetimi",
  fal_media: "ücretli bulut üretimi",
};

export function securityReport(): Report {
  const items: CheckItem[] = [];
  const envFile = path.join(/*turbopackIgnore: true*/ ROOT, ".env.local");

  // 1) Anahtar dosyası
  if (fs.existsSync(envFile)) {
    const mode = fs.statSync(envFile).mode & 0o777;
    const open = process.platform !== "win32" && (mode & 0o077) !== 0;
    items.push({
      area: "Anahtarlar",
      status: open ? "warn" : "ok",
      title: open ? `.env.local başka kullanıcılarca okunabilir (izin ${mode.toString(8)}).` : ".env.local yalnızca sana açık.",
      fix: open ? "Terminalde: chmod 600 .env.local" : undefined,
    });
  } else {
    items.push({ area: "Anahtarlar", status: "info", title: "Henüz .env.local yok (bulut anahtarı girilmemiş)." });
  }
  try {
    const gi = fs.readFileSync(path.join(/*turbopackIgnore: true*/ ROOT, ".gitignore"), "utf8");
    const ok = /\.env\*?\.local|\.env\.local/.test(gi);
    items.push({
      area: "Anahtarlar",
      status: ok ? "ok" : "fail",
      title: ok ? ".env.local Git'e eklenmiyor." : ".gitignore anahtar dosyasını dışlamıyor!",
      fix: ok ? undefined : ".gitignore dosyasına `.env*.local` satırını ekle.",
    });
  } catch {
    items.push({ area: "Anahtarlar", status: "warn", title: ".gitignore bulunamadı.", fix: "Projeyi paylaşmadan önce `.env*.local` satırıyla bir .gitignore ekle." });
  }

  // 2) Anahtar sızıntısı: paylaşılabilir dosyalar ve ajan talimatları
  const leaks: string[] = [];
  for (const f of [paths.agentsConfig, paths.mcpConfig, paths.manifesto, path.join(DATA_DIR, "settings.json"), path.join(ROOT, ".env.example"), paths.lessons]) {
    try {
      const hit = scanForKeys(path.relative(ROOT, f), fs.readFileSync(/*turbopackIgnore: true*/ f, "utf8"));
      if (hit) leaks.push(hit);
    } catch {
      /* dosya yok */
    }
  }
  const agents = getDb().select().from(schema.agents).all();
  for (const a of agents) {
    const hit = scanForKeys(`"${a.name}" ajanının talimatı`, a.systemPrompt);
    if (hit) leaks.push(hit);
  }
  const lib = getDb().select({ title: schema.memoryDocs.title, content: schema.memoryDocs.content }).from(schema.memoryDocs).all();
  for (const d of lib) {
    const hit = scanForKeys(`"${d.title}" belgesi`, d.content ?? "");
    if (hit) leaks.push(hit);
  }
  items.push(
    leaks.length
      ? {
          area: "Anahtarlar",
          status: "fail",
          title: "Açıkta duran anahtar bulundu.",
          detail: leaks.join("; "),
          fix: "Anahtarı oradan sil, sağlayıcının panelinden iptal edip yenisini üret ve yalnızca Ayarlar ekranından gir.",
        }
      : { area: "Anahtarlar", status: "ok", title: "Ayar dosyalarında, ajan talimatlarında ve kütüphanede açık anahtar yok." },
  );

  // 3) MCP yetkileri
  const s = bootstrap();
  const servers = s.ok ? s.result.config.mcp.mcpServers : {};
  const active = agents.filter((a) => a.isActive);
  const unknown = new Map<string, string[]>();
  const risky = new Map<string, string[]>();
  for (const a of active) {
    for (const m of (a.allowedMcps as string[] | null) ?? []) {
      if (!servers[m]) unknown.set(m, [...(unknown.get(m) ?? []), a.name]);
      else if (RISKY[m] && servers[m].enabled) risky.set(m, [...(risky.get(m) ?? []), a.name]);
    }
  }
  if (unknown.size)
    items.push({
      area: "MCP yetkileri",
      status: "warn",
      title: "Tanımsız araçlara yetki verilmiş.",
      detail: [...unknown].map(([m, who]) => `${m} → ${who.join(", ")}`).join(" · "),
      fix: "Ajan Stüdyosu'nda bu yetkileri kaldır ya da aracı mcp-config.json'a ekle.",
    });
  const fsRoot = (servers.filesystem?.args ?? []).at(-1) ?? "";
  const fsScoped = Boolean(fsRoot) && path.resolve(ROOT, fsRoot).startsWith(DATA_DIR);
  for (const [m, who] of risky)
    items.push({
      area: "MCP yetkileri",
      // Dosya aracı yalnızca ./data ile sınırlıysa geniş yetki düşük risklidir
      status: who.length > 6 && !(m === "filesystem" && fsScoped) ? "warn" : "info",
      title: `${m} (${RISKY[m]}) yetkisi ${who.length} ajanda.`,
      detail: who.join(", "),
      fix: who.length > 6 ? "Bu yetkiyi yalnızca gerçekten ihtiyaç duyan ajanlarda bırak." : undefined,
    });
  for (const [name, srv] of Object.entries(servers)) {
    if (!srv.enabled) continue;
    if (name === "filesystem") {
      const root = (srv.args ?? []).at(-1) ?? "";
      const inside = root && path.resolve(ROOT, root).startsWith(ROOT);
      items.push({
        area: "MCP yetkileri",
        status: inside ? "ok" : "warn",
        title: inside ? `Dosya aracı yalnızca "${root}" klasörüne erişebiliyor.` : `Dosya aracı proje dışına erişebilir (${root || "kök belirtilmemiş"}).`,
        fix: inside ? undefined : "mcp-config.json → filesystem → args son değerini ./data yap.",
      });
    }
    if (srv.type !== "internal" && /kullandığın kadar öde|ücretli|paid/i.test(srv.notes ?? "") && !srv.requires_user_approval)
      items.push({
        area: "MCP yetkileri",
        status: "warn",
        title: `${name} ücretli görünüyor ama onaysız çalışabilir.`,
        fix: `mcp-config.json → ${name} → "requires_user_approval": true`,
      });
    if ((srv.type === "http" || srv.type === "sse") && srv.url?.startsWith("http://") && !/127\.0\.0\.1|localhost/.test(srv.url))
      items.push({ area: "MCP yetkileri", status: "warn", title: `${name} şifresiz (http) bir uzak adrese bağlanıyor.`, fix: "Adresi https yap." });
  }

  // 4) Ağ erişimi
  const net = gate()?.ozetle();
  items.push(
    net?.vekil
      ? { area: "Ağ", status: "info", title: "Stüdyo sunucu kurulumunda çalışıyor; girişi öndeki parola koruyor." }
      : net?.acik
        ? {
            area: "Ağ",
            status: "info",
            title: `Stüdyo aynı ağdaki eşleştirilmiş cihazlara açık (${net.cihazlar.length} cihaz).`,
            detail: "Eşleştirilmiş cihaz projeleri görür, ajanlarla konuşur ve onay verebilir. Aynı ağdaki trafik şifreli değildir.",
            fix: "Ortak ya da güvenmediğin bir ağdaysan Ayarlar → Telefon ve ortak yazar anahtarını kapat.",
          }
        : { area: "Ağ", status: "ok", title: "Stüdyo yalnızca bu bilgisayardan açılabiliyor." },
  );

  return { kind: "security", at: new Date().toISOString(), items };
}

/* ---------------- Sohbet biçimi ---------------- */

const ICON: Record<CheckStatus, string> = { ok: "✓", warn: "!", fail: "✕", info: "·" };

export function summarize(r: Report): { ok: number; warn: number; fail: number } {
  return {
    ok: r.items.filter((i) => i.status === "ok").length,
    warn: r.items.filter((i) => i.status === "warn").length,
    fail: r.items.filter((i) => i.status === "fail").length,
  };
}

export function reportMarkdown(r: Report, intro?: string): string {
  const s = summarize(r);
  const head =
    intro ??
    (r.kind === "service"
      ? s.fail
        ? `Atölyeyi taradım: **${s.fail} arıza**, ${s.warn} uyarı var. Aşağıda ne yapman gerektiğini yazdım.`
        : s.warn
          ? `Atölyeyi taradım: çalışıyor, ama dikkat etmen gereken **${s.warn} nokta** var.`
          : "Atölyeyi taradım: her şey yolunda."
      : s.fail
        ? `Güvenlik denetimi: **${s.fail} kritik bulgu**, ${s.warn} uyarı.`
        : s.warn
          ? `Güvenlik denetimi: kritik bir şey yok, **${s.warn} iyileştirme** öneriyorum.`
          : "Güvenlik denetimi: temiz.");
  const areas = [...new Set(r.items.map((i) => i.area))];
  const body = areas
    .map((a) => {
      const lines = r.items
        .filter((i) => i.area === a)
        .map((i) => {
          let l = `- ${ICON[i.status]} ${i.title}`;
          if (i.detail) l += ` ${i.detail}`;
          if (i.fix && i.status !== "ok") l += `\n  - *Çözüm:* ${i.fix}`;
          return l;
        });
      return `### ${a}\n${lines.join("\n")}`;
    })
    .join("\n\n");
  return `${head}\n\n${body}`;
}

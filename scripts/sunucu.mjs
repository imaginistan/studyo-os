/**
 * Stüdyo OS sunucusu: Next.js'i kapının (kapi.mjs) arkasında çalıştırır.
 *   node scripts/sunucu.mjs           → geliştirme (baslat.sh bunu kullanır)
 *   node scripts/sunucu.mjs --uretim  → derlenmiş sürüm (npm start)
 *
 * Varsayılan olarak yalnızca 127.0.0.1 dinlenir. Ayarlar → Telefon ve ortak yazar açılırsa ağ
 * adresleri de dinlenir; oradan yalnızca kodla eşleştirilmiş cihazlar girebilir.
 */
import { EventEmitter } from "node:events";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CEREZ_SECENEK, sayfa } from "./kapi-sayfa.mjs";
import { CEREZ, Kapi } from "./kapi.mjs";

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(KOK);
const uretim = process.argv.includes("--uretim");
if (uretim) process.env.NODE_ENV = "production";
const PORT = Number(process.env.PORT) || 3333;
const vekil = process.env.STUDYO_VEKIL === "1";

const { default: next } = await import("next");
const kapi = new Kapi({ dosya: path.resolve(KOK, process.env.STUDYO_DATA_DIR ?? "./data", "telefon.json"), vekil });
globalThis[Symbol.for("studyo.kapi")] = kapi;

// Next.js kendi WebSocket dinleyicisini buraya takar; bağlantıları kapıdan geçirdikten sonra biz iletiriz.
const yukseltme = new EventEmitter();
const app = next({ dev: !uretim, dir: KOK, hostname: "localhost", port: PORT, httpServer: yukseltme });
const isle = app.getRequestHandler();
let hazirla;
const hazir = new Promise((ok) => (hazirla = ok));

function yaz(res, kod, tur, govde, ek = {}) {
  res.writeHead(kod, { "content-type": `${tur}; charset=utf-8`, "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "same-origin", ...ek });
  res.end(govde);
}

function reddet(req, res, red) {
  const api = /^\/api(\/|\?|$)/i.test(req.url ?? "");
  if (red === "kod" && !api) return yaz(res, 401, "text/html", sayfa(req));
  const mesaj = red === "kod" ? "Bu cihaz stüdyoyla eşleştirilmemiş. Sayfayı yenile ve eşleştirme kodunu gir." : "Bu istek stüdyonun kendi sayfasından gelmedi, bu yüzden kabul edilmedi.";
  return yaz(res, red === "kod" ? 401 : 403, "application/json", JSON.stringify({ error: mesaj }));
}

/** Eşleştirme formu: küçük, sınırlı bir gövde. */
function eslestir(req, res) {
  let govde = "";
  req.setEncoding("utf8");
  req.on("data", (p) => {
    govde += p;
    if (govde.length > 2000) req.destroy();
  });
  req.on("end", () => {
    const jeton = kapi.esles(new URLSearchParams(govde).get("kod") ?? "", cihazAdi(req));
    if (!jeton) return yaz(res, 401, "text/html", sayfa(req, true));
    yaz(res, 303, "text/plain", "", { location: "/", "set-cookie": `${CEREZ}=${jeton}; ${CEREZ_SECENEK}` });
  });
}

function cihazAdi(req) {
  const ua = String(req.headers["user-agent"] ?? "");
  return /iPhone|iPad|Android|Windows|Mac OS X|Linux/.exec(ua)?.[0].replace("Mac OS X", "Mac") ?? "?";
}

function sunucu(giris) {
  const s = http.createServer((req, res) => {
    const k = kapi.karar(req, giris);
    if (giris === "ag" && req.method === "POST" && req.url === "/kapi/eslestir" && k.red !== "yabanci") return eslestir(req, res);
    if (k.red) return reddet(req, res, k.red);
    kapi.damgala(req, k.izin);
    hazir.then(() => isle(req, res)).catch((e) => {
      console.error("[Stüdyo OS] İstek işlenemedi:", e);
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    });
  });
  s.on("upgrade", (req, socket, head) => {
    socket.on("error", () => {});
    const k = kapi.karar(req, giris);
    if (k.red || k.izin === "ag" || !yukseltme.emit("upgrade", req, socket, head)) socket.destroy();
  });
  return s;
}

const dinle = (s, adres) =>
  new Promise((ok, hata) => {
    s.once("error", hata);
    s.listen(PORT, adres, () => {
      s.off("error", hata);
      s.on("error", (e) => console.error("[Stüdyo OS] Sunucu:", e.message));
      ok();
    });
  });

/** Ağ dinleyicileri: adres → sunucu. Wi-Fi değişince adresler yenilenir. */
const ag = new Map();
async function agiEsitle() {
  const istenen = new Set();
  if (kapi.durum.acik && !vekil)
    for (const liste of Object.values(os.networkInterfaces())) for (const n of liste ?? []) if (n.family === "IPv4" && !n.internal) istenen.add(n.address);
  for (const [adres, s] of ag)
    if (!istenen.has(adres)) {
      ag.delete(adres);
      s.close();
      s.closeAllConnections();
    }
  for (const adres of istenen) {
    if (ag.has(adres)) continue;
    const s = sunucu("ag");
    ag.set(adres, s);
    try {
      await dinle(s, adres);
      if (ag.get(adres) !== s) s.close();
    } catch (e) {
      if (ag.get(adres) === s) ag.delete(adres);
      console.error(`[Stüdyo OS] ${adres} dinlenemedi: ${e.message}`);
    }
  }
}
kapi.degisti = agiEsitle;
kapi.kopar = () => ag.forEach((s) => s.closeAllConnections());

const yerel = sunucu(vekil ? "vekil" : "yerel");
try {
  await dinle(yerel, vekil ? "0.0.0.0" : "127.0.0.1");
} catch (e) {
  console.error(e.code === "EADDRINUSE" ? `[Stüdyo OS] ${PORT} kapısı dolu: stüdyo zaten açık olabilir (http://localhost:${PORT}).` : e);
  process.exit(1);
}
if (!vekil) dinle(sunucu("yerel"), "::1").catch(() => {});
await app.prepare();
hazirla();
await agiEsitle();
if (!vekil) setInterval(() => void agiEsitle(), 20_000).unref();
console.log(`[Stüdyo OS] http://localhost:${PORT}${kapi.durum.acik && !vekil ? " · ağdaki eşleştirilmiş cihazlara açık" : ""}`);

for (const sinyal of ["SIGINT", "SIGTERM"])
  process.once(sinyal, () => {
    setTimeout(() => process.exit(0), 3000).unref();
    app.close().finally(() => process.exit(0));
  });

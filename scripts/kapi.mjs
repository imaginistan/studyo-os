/**
 * Stüdyonun kapısı: her istek Next.js'e ulaşmadan önce buradan geçer.
 *
 *  - yerel : bu bilgisayar (yalnızca 127.0.0.1'i dinleyen sunucudan gelir)
 *  - cihaz : kodla eşleştirilmiş telefon ya da ortak yazarın bilgisayarı
 *  - vekil : parola koruması önünde duran sunucu kurulumu (sunucu/ klasörü, STUDYO_VEKIL=1)
 *
 * Kimlik, isteğin geldiği bağlantıya göre verilir; istemcinin yazdığı başlıklara göre asla.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const BASLIK = "x-studyo-kapi";
export const CEREZ = "studyo_cihaz";
const KOD_HARFLERI = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const KOD_SURESI = 10 * 60_000;
const KOD_DENEME = 10;
const CEREZ_SURESI = 180 * 24 * 3600;
const YEREL_ADLAR = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Tarayıcı bunları çerezsiz ister; eşleştirme ekranında da gerekirler. Kişisel veri içermezler. */
const HERKESE_ACIK = /^\/(manifest\.webmanifest|favicon\.ico|apple-icon[^/]*|icon[^/]*|icons\/[a-z0-9-]+\.png)$/;

const ozet = (s) => crypto.createHash("sha256").update(s).digest("hex");
const esit = (a, b) => crypto.timingSafeEqual(Buffer.from(ozet(a)), Buffer.from(ozet(b)));

export function yerelAd(host) {
  return YEREL_ADLAR.has(String(host ?? "").toLowerCase().replace(/:\d+$/, ""));
}

/** İsteği başka bir site mi başlattı? (Tarayıcı dışındaki istemciler bu başlıkları göndermez.) */
export function yabanciSite(req, { vekil = false } = {}) {
  const h = req.headers;
  const yontem = req.method ?? "GET";
  const okuma = yontem === "GET" || yontem === "HEAD";
  const yol = yolu(req);
  if (h.origin !== undefined) {
    let host = null;
    try {
      const u = new URL(h.origin);
      // Vekil https'i sonlandırır; doğrudan bağlantıda şema http olmalı
      if (vekil || u.protocol === "http:") host = u.host;
    } catch {}
    if (!host || host.toLowerCase() !== String(h.host ?? "").toLowerCase()) return true;
  }
  const kaynak = h["sec-fetch-site"];
  if (kaynak === undefined || kaynak === "same-origin" || kaynak === "none") return false;
  // Başka bir sayfadaki bağlantıya tıklayıp stüdyoyu açmak serbest; veri uçları ve çerçeve içine alma değil
  const gezinme = okuma && h["sec-fetch-mode"] === "navigate" && h["sec-fetch-dest"] === "document";
  return !(gezinme && !/^\/api(\/|$)/i.test(yol));
}

function yolu(req) {
  try {
    return decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  } catch {
    return "/api";
  }
}

function cerez(req) {
  for (const p of String(req.headers.cookie ?? "").split(";")) {
    const i = p.indexOf("=");
    if (i > 0 && p.slice(0, i).trim() === CEREZ) return p.slice(i + 1).trim();
  }
  return "";
}

export class Kapi {
  /** @param {{ dosya: string, vekil?: boolean }} secenek */
  constructor({ dosya, vekil = false }) {
    this.dosya = dosya;
    this.vekil = vekil;
    this.sir = crypto.randomBytes(24).toString("hex");
    this.kod = null;
    this.degisti = () => {};
    this.kopar = () => {};
    this.durum = { acik: false, cihazlar: [] };
    try {
      const d = JSON.parse(fs.readFileSync(dosya, "utf8"));
      this.durum = {
        acik: d.acik === true,
        cihazlar: Array.isArray(d.cihazlar) ? d.cihazlar.filter((c) => c && typeof c.id === "string" && /^[0-9a-f]{64}$/.test(c.ozet)) : [],
      };
    } catch {}
  }

  kaydet() {
    fs.mkdirSync(path.dirname(this.dosya), { recursive: true });
    const gecici = `${this.dosya}.yeni`;
    fs.writeFileSync(gecici, JSON.stringify(this.durum, null, 2) + "\n", { mode: 0o600 });
    fs.renameSync(gecici, this.dosya);
  }

  ozetle() {
    if (this.kod && Date.now() > this.kod.bitis) this.kod = null;
    return {
      vekil: this.vekil,
      acik: this.durum.acik,
      kod: this.kod?.deger ?? null,
      kodBitis: this.kod?.bitis ?? null,
      cihazlar: this.durum.cihazlar.map(({ id, ad, eklendi }) => ({ id, ad, eklendi })),
    };
  }

  async ac(acik) {
    this.durum.acik = !!acik;
    this.kod = null;
    this.kaydet();
    await this.degisti();
  }

  yeniKod() {
    const deger = Array.from({ length: 8 }, () => KOD_HARFLERI[crypto.randomInt(KOD_HARFLERI.length)]).join("");
    this.kod = { deger, bitis: Date.now() + KOD_SURESI, kalan: KOD_DENEME };
    return this.kod;
  }

  cihazSil(id) {
    this.durum.cihazlar = this.durum.cihazlar.filter((c) => c.id !== id);
    this.kaydet();
    // Açık canlı akışlar da kapansın
    this.kopar();
  }

  /** Doğru kod bir kez kullanılır; çok yanlış denemede kod yanar. */
  esles(girilen, ad) {
    const k = this.kod;
    if (!k || Date.now() > k.bitis || k.kalan <= 0) {
      this.kod = null;
      return null;
    }
    k.kalan--;
    if (!esit(String(girilen).toUpperCase().replace(/[^A-Z0-9]/g, ""), k.deger)) return null;
    this.kod = null;
    const jeton = crypto.randomBytes(32).toString("base64url");
    this.durum.cihazlar.push({ id: crypto.randomUUID(), ad: String(ad).slice(0, 60), ozet: ozet(jeton), eklendi: new Date().toISOString() });
    this.kaydet();
    return jeton;
  }

  cihazMi(req) {
    const j = cerez(req);
    if (!j) return false;
    const o = ozet(j);
    return this.durum.cihazlar.some((c) => crypto.timingSafeEqual(Buffer.from(c.ozet), Buffer.from(o)));
  }

  /**
   * @param {"yerel"|"ag"|"vekil"} giris İsteğin geldiği dinleyici
   * @returns {{ izin: "yerel"|"cihaz"|"vekil"|"ag" } | { red: "yabanci"|"kod" }}
   */
  karar(req, giris) {
    if (yabanciSite(req, { vekil: giris === "vekil" })) return { red: "yabanci" };
    if (giris === "vekil") return { izin: "vekil" };
    if (giris === "yerel") return yerelAd(req.headers.host) ? { izin: "yerel" } : { red: "yabanci" };
    if (this.cihazMi(req)) return { izin: "cihaz" };
    const yol = yolu(req);
    if ((req.method === "GET" || req.method === "HEAD") && HERKESE_ACIK.test(yol)) return { izin: "ag" };
    // Dış MCP istemcisi: yetkiyi rotanın kendisi STUDYO_MCP_TOKEN ile denetler
    if (yol === "/api/mcp" && req.headers.authorization) return { izin: "ag" };
    return { red: "kod" };
  }

  /** Geçen isteği damgalar; istemcinin bu alanlara yazdıkları silinir. */
  damgala(req, izin) {
    for (const ad of Object.keys(req.headers)) if (ad === BASLIK || (izin !== "vekil" && /^(x-forwarded-|forwarded$|x-real-ip$)/.test(ad))) delete req.headers[ad];
    req.headers[BASLIK] = `${this.sir}:${izin}`;
  }

  /** Uygulama kodunun sorduğu soru: bu istek gerçekten bu bilgisayardan mı? */
  yerelMi(damga) {
    return typeof damga === "string" && esit(damga, `${this.sir}:yerel`);
  }
}

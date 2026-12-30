/*
 * Stüdyo OS · Sinema motoru çalışma zamanı (sahneden önce yüklenir).
 * Sahne saatini sanal yapar: performance.now, Date.now, requestAnimationFrame ve Math.random kare zamanına bağlıdır.
 * Böylece aynı sahne her render'da aynı filmi verir ve kareler paralel çizilebilir.
 */
(() => {
  let now = 0;
  const D0 = Date.UTC(2026, 0, 1);
  const rafQ = [];
  let rafId = 0;
  performance.now = () => now;
  Date.now = () => D0 + now;
  window.requestAnimationFrame = (cb) => {
    rafQ.push([++rafId, cb]);
    return rafId;
  };
  window.cancelAnimationFrame = (id) => {
    const i = rafQ.findIndex((q) => q[0] === id);
    if (i >= 0) rafQ.splice(i, 1);
  };
  let s = 0x2545f491;
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = s;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };

  let cfg = null;
  const bekleyen = [];
  window.Sahne = {
    /** { sure, fps, en, boy, baslik, not, ses, hazirla?(), ciz(t), boyut?(en, boy) } */
    kur(o) {
      if (!o || typeof o.ciz !== "function") throw new Error("Sahne.kur: ciz(t) işlevi gerekli");
      cfg = o;
      const num = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
      window.__sahne = {
        sure: num(o.sure, 10, 0.5, 300),
        fps: Math.round(num(o.fps, 24, 8, 60)),
        en: Math.round(num(o.en, 1920, 64, 3840) / 2) * 2,
        boy: Math.round(num(o.boy, 1080, 64, 3840) / 2) * 2,
        baslik: String(o.baslik || "Sinema sahnesi").slice(0, 80),
        not: o.not ? String(o.not).slice(0, 1200) : undefined,
        ses: o.ses || undefined,
      };
    },
    /** Hazırlık sözü (doku, görsel yükleme): ilk kareden önce beklenir */
    bekle(p) {
      bekleyen.push(Promise.resolve(p));
      return p;
    },
    get t() {
      return now / 1000;
    },
  };
  window.__hazir = async () => {
    if (document.fonts) {
      // Canvas'ta kullanılacak yazı tipleri açıkça yüklenir (yalnızca CSS'te kullanılanlar kendiliğinden yüklenir)
      await Promise.all(["Fraunces", "Caveat", "Space Grotesk"].flatMap((f) => [document.fonts.load(`400 40px "${f}"`, "ÇĞİÖŞÜçğıöşü"), document.fonts.load(`700 40px "${f}"`, "ÇĞİÖŞÜ")])).catch(() => {});
      await document.fonts.ready;
    }
    await Promise.all(bekleyen);
    if (cfg && cfg.hazirla) await cfg.hazirla();
  };
  window.__ciz = async (t) => {
    now = t * 1000;
    const q = rafQ.splice(0);
    for (const [, cb] of q) cb(now);
    await cfg.ciz(t);
  };
  window.__boyut = (w, h) => cfg && cfg.boyut && cfg.boyut(w, h);
})();

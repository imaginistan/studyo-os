// Stüdyo OS · tarayıcı sürümü · atölye sahnesi
// Asıl uygulamadaki 2D kuşbakışı loftun (components/studio-2d/Atolye2D.tsx, studio/layout.ts,
// RoomTag.tsx, Atmosphere.tsx) bağımlılıksız karşılığı. WebGL yok: düz HTML/SVG + CSS,
// ekran kartı olmayan makinede de akıcı. Renkler theme/atolye.ts ile aynı.
// SPDX-License-Identifier: AGPL-3.0-or-later

export const TEMA = {
  dept: { council: "#8c3b2e", writers: "#3f5a6b", visuals: "#a1683a", magazine: "#5e6b45", audio_post: "#6a4a6b", production: "#4f4a42", service: "#4d6a6d" },
  durum: { idle: "#8f8371", thinking: "#c99a45", working: "#8a9873" },
  m: { deskTop: "#a87a4b", desk: "#5b3a22", rug: "#8c4a32", brick: "#8e4a33", concrete: "#6e655a", foliage: "#5d7a3e", mezzanine: "#6e4a2c", steel: "#26231f", floor: "#8a6038" },
  sun: "#ffd29a", lamp: "#ffb866", sage: "#8a9873", accent: "#b8643a",
};

const KISA = {
  tr: { council: "Yaratıcı Konsey", writers: "Senaryo & Edebiyat", visuals: "Görsel Sanat & Sinema", magazine: "Kültür Dergisi", audio_post: "Müzik & Ses", production: "Yapım & Planlama", service: "Teknik Servis" },
  en: { council: "Creative Council", writers: "Screenwriting & Literature", visuals: "Visual Art & Cinema", magazine: "Culture Magazine", audio_post: "Music & Sound", production: "Production & Planning", service: "Tech Service" },
};
const ODA_NO = { writers: 1, visuals: 2, magazine: 3, audio_post: 4, production: 5, service: 6 };
const SIMGE = {
  council: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2M4.9 4.9l1.4 1.4M19.1 4.9l-1.4 1.4"/>',
  writers: '<path d="M12 2l5 7-5 13-5-13z"/><path d="M12 9v5"/><circle cx="12" cy="9" r="1.2"/>',
  visuals: '<rect x="3" y="9" width="18" height="12" rx="1"/><path d="M3 9l2.5-5 16 2.5L21 9"/><path d="M8.5 4.6L7 9M14 5.4L12.5 9"/>',
  magazine: '<path d="M4 4h13v16H6a2 2 0 0 1-2-2z"/><path d="M17 8h3v10a2 2 0 0 1-2 2"/><path d="M7 8h7M7 11h7M7 14h5"/>',
  audio_post: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  production: '<rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M9 4V2.5h6V4"/><path d="M8.5 11l2 2 4-4M8.5 17h7"/>',
  service: '<path d="M14.5 5.5a4 4 0 0 0-5.3 5.3L3 17l4 4 6.2-6.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.8-.6-.6-2.8z"/>',
};
const SOZ = {
  tr: { mural: "HAYAL GÜCÜ İKTİDARA", lounge: "Dinlenme köşesi", prod: "Prodüksiyon köşesi · ışık, kamera, ekranlar", ortak: "Ortak masa", dusunuyor: "düşünüyor…", yaziyor: "yazıyor…" },
  en: { mural: "IMAGINATION TO POWER", lounge: "Lounge corner", prod: "Production corner · lights, camera, screens", ortak: "Common table", dusunuyor: "thinking…", yaziyor: "writing…" },
};

const kacis = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
export const basHarf = (ad) => ad.replace(/\(.*?\)/g, "").split(/[\s&/·.-]+/).filter((w) => w && !/^\d/.test(w)).slice(0, 2).map((w) => w[0].toLocaleUpperCase("tr")).join("");

export function odaEtiketi(deptId, dil, kucuk = true) {
  const no = deptId === "council" ? "★" : ODA_NO[deptId] ?? "•";
  const egim = ((hash(deptId) % 7) - 3) * 0.9;
  return `<span class="oda-etiket${kucuk ? " kucuk" : ""}" style="transform:rotate(${egim}deg)"><span class="bant"><span class="no">${no}</span><svg viewBox="0 0 24 24" fill="none" stroke="#a8432c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SIMGE[deptId] || ""}</svg><span class="el">${kacis((KISA[dil] || KISA.tr)[deptId] || deptId)}</span></span></span>`;
}
export const odaKisaAd = (deptId, dil) => (KISA[dil] || KISA.tr)[deptId] || deptId;

// ---------------------------------------------------------------- 2D kat planı
// Odalar CSS ızgarasında, masalar oda içinde sırayla akar. Konumlar yüzdeyle hesaplanmadığı için
// alan ne kadar daralırsa daralsın etiketler ve masalar birbirinin üstüne binmez; sığmazsa sahne kayar.
/** Masaüstü 2D atölye. ajanAd(a) dile göre ad döndürür. */
export function atolyeHtml(VERI, dil, ajanAd) {
  const s = SOZ[dil] || SOZ.tr;
  const masa = (ag) => `<button type="button" class="masa" data-ajan="${ag.id}" data-durum="idle" style="--renk:${TEMA.dept[ag.dept] || TEMA.accent}" title="${kacis(ajanAd(ag))}">
        <span class="lamba-isik" aria-hidden="true"></span>
        <span class="balon" aria-hidden="true"></span>
        <span class="tabla" aria-hidden="true"></span>
        <span class="kisi">${kacis(basHarf(ag.ad.tr))}<i class="nokta"></i></span>
        <span class="isim">${kacis(ajanAd(ag))}</span>
      </button>`;
  const oda = (d) => {
    const ust = d.id === "council";
    const renk = TEMA.dept[d.id] || TEMA.accent;
    return `<section class="oda-alan${ust ? " ust" : ""}" data-oda="${d.id}" aria-label="${kacis(d.ad[dil] || d.ad.tr)}"${ust ? "" : ` style="background:${renk}33;border-color:${renk}55"`}>${odaEtiketi(d.id, dil)}<div class="masalar">${VERI.ajanlar.filter((a) => a.dept === d.id).map(masa).join("")}</div></section>`;
  };
  const kose = (tur, metin) => `<div class="kose ${tur}">${kacis(metin)}</div>`;
  const zemin = VERI.departmanlar.filter((d) => d.id !== "council").map(oda);
  // Ortak masa ızgaranın ortasında durur: ilk sıra üç oda, ikinci sıranın ortası avlu
  zemin.splice(4, 0, `<div class="avlu"><i aria-hidden="true"></i><span>${kacis(s.ortak)}</span></div>`);
  return `<div class="levha" role="heading" aria-level="2"><span>${kacis(s.mural)}</span></div>
    <div class="kat"><div class="pencere-isigi"></div>${VERI.departmanlar.filter((d) => d.id === "council").map(oda).join("")}${zemin.join("")}${kose("production", s.prod)}${kose("lounge", s.lounge)}</div>`;
}

// ---------------------------------------------------------------- telefon odaları (MobileRooms.tsx)
export const MOBIL_ODALAR = [
  { id: "konsey", depts: ["council"], ad: { tr: "Konsey", en: "Council" } },
  { id: "senaryo", depts: ["writers"], ad: { tr: "Senaryo", en: "Script" } },
  { id: "gorsel", depts: ["visuals"], ad: { tr: "Görsel", en: "Visual" } },
  { id: "ses", depts: ["audio_post"], ad: { tr: "Ses·Kurgu", en: "Sound·Edit" } },
  { id: "yayin", depts: ["magazine"], ad: { tr: "Yayın", en: "Publish" } },
  { id: "yapim", depts: ["production", "service"], ad: { tr: "Yapım", en: "Production" } },
];

export function mobilOdalarHtml(VERI, dil, ajanAd, ajanRol) {
  let h = "";
  for (const r of MOBIL_ODALAR) {
    const list = VERI.ajanlar.filter((a) => r.depts.includes(a.dept));
    const bas = r.depts.map((d) => odaKisaAd(d, dil)).join(" · ");
    h += `<section class="m-oda" data-moda="${r.id}" aria-label="${kacis(r.ad[dil])}"><div class="m-kart">${odaEtiketi(r.depts[0], dil, false)}<h2>${kacis(bas)}</h2><p class="m-say">${list.length} ${dil === "tr" ? "masa" : "desks"}</p><ul>`;
    for (const a of list) {
      const renk = TEMA.dept[a.dept] || TEMA.accent;
      h += `<li><button type="button" class="m-masa" data-ajan="${a.id}" data-durum="idle" style="--renk:${renk}"><span class="kisi">${kacis(basHarf(a.ad.tr))}</span><span class="m-durum"><i></i><b></b></span><strong>${kacis(ajanAd(a))}</strong><small>${kacis(ajanRol(a))}</small></button></li>`;
    }
    h += `</ul></div></section>`;
  }
  return h;
}

// ---------------------------------------------------------------- atmosfer (Atmosphere.tsx, SINIF teması, 2D yerleşim)
function tohumlu(seed) { return () => { seed = (seed * 16807) % 2147483647; return Math.round(((seed - 1) / 2147483646) * 1000) / 1000; }; }
const BASE = {
  tl: { at: { x: -470, y: -330 }, pts: [{ x: -540, y: -370 }, { x: -470, y: -320 }, { x: -400, y: -360 }, { x: -340, y: -300 }] },
  tr: { at: { x: 480, y: -360 }, pts: [{ x: 360, y: -290 }, { x: 430, y: -350 }, { x: 500, y: -310 }, { x: 560, y: -370 }, { x: 540, y: -260 }] },
  bc: { at: { x: 10, y: 390 }, pts: [{ x: -70, y: 400 }, { x: 0, y: 370 }, { x: 80, y: 410 }, { x: 30, y: 440 }] },
  bl: { at: { x: -420, y: 290 }, pts: [{ x: -500, y: 250 }, { x: -430, y: 290 }, { x: -350, y: 260 }, { x: -380, y: 350 }, { x: -470, y: 380 }] },
  br: { at: { x: 430, y: 260 }, pts: [{ x: 350, y: 220 }, { x: 420, y: 260 }, { x: 510, y: 230 }, { x: 480, y: 320 }] },
  l: { at: { x: -490, y: 40 }, pts: [{ x: -520, y: -10 }, { x: -470, y: 30 }, { x: -510, y: 80 }] },
  r: { at: { x: 480, y: 30 }, pts: [{ x: 460, y: -20 }, { x: 510, y: 20 }, { x: 470, y: 70 }] },
};
const tasi = (s, at) => ({ at, pts: BASE[s].pts.map((p) => ({ x: p.x + at.x - BASE[s].at.x, y: p.y + at.y - BASE[s].at.y })) });
const SLOTS_2D = { tl: tasi("tl", { x: -500, y: -300 }), l: tasi("l", { x: -490, y: -60 }), bl: tasi("bl", { x: -490, y: 190 }), bc: tasi("bc", { x: -490, y: 400 }), tr: tasi("tr", { x: 500, y: -330 }), r: tasi("r", { x: 500, y: -60 }), br: tasi("br", { x: 500, y: 190 }) };
// 3D sahnede bina ortayı kapladığı için sözcükler köşelere çekilir (Atmosphere.tsx SLOTS_3D)
const SLOTS_3D = { ...BASE, tl: tasi("tl", { x: -520, y: -330 }), tr: tasi("tr", { x: 500, y: -330 }), l: tasi("l", { x: -235, y: 420 }) };
const hub = (S, s) => S[s].pts[Math.floor(S[s].pts.length / 2)];
const INK = { a: "#e0704f", b: "#f1e2c4", s: "#f3c77a", n: "#e6d3b6", x: "#e0704f" };
const KELIMELER = [
  { slot: "tl", w: { tr: "Sermaye", en: "Capital" }, pole: "a", note: { tr: "kapı tutanlar", en: "gatekeepers" } },
  { slot: "tr", w: { tr: "Emek", en: "Labour" }, pole: "b", note: { tr: "inatçı gençler", en: "stubborn youth" } },
  { slot: "bl", w: { tr: "Merkez", en: "Centre" }, pole: "a" },
  { slot: "br", w: { tr: "Çevre", en: "Periphery" }, pole: "b" },
  { slot: "l", w: { tr: "Yaratım", en: "Creation" }, pole: "n" },
  { slot: "r", w: { tr: "Tüketim", en: "Consumption" }, pole: "x" },
  { slot: "bc", w: { tr: "Kolektif", en: "Collective" }, pole: "s", note: { tr: "kendi masan", en: "your own desk" } },
];
const BAGLAR = [["tr", "bc"], ["br", "bc"], ["l", "bc"]];
const EPIGRAF = { tr: ["Onların kapısında beklemeyi bırak. Masanı aç. Kendi kolektifini kur.", "Sınıf & Kültür Diyalektiği · Kurucu Manifesto"], en: ["Stop waiting at their door. Open your desk. Build your own collective.", "Dialectics of Class & Culture · Founding Manifesto"] };
const SERIT_YOL = "M-120 405 C 280 125, 680 -65, 1060 -15 S 1620 205, 1740 25";
const PORTRELER = [["eisenstein", "EISENSTEIN"], ["nazim", "NAZIM HİKMET"], ["vertov", "VERTOV"], ["sabahattin", "SABAHATTİN ALİ"], ["chaplin", "CHAPLIN"], ["yasarkemal", "YAŞAR KEMAL"], ["pasolini", "PASOLINI"], ["mumcu", "UĞUR MUMCU"], ["gorki", "GORKİ"], ["guney", "YILMAZ GÜNEY"], ["reed", "JOHN REED"]];

function sigdir(slotlar, halfW, halfH) {
  const out = {};
  for (const [k, s] of Object.entries(slotlar)) {
    const limX = Math.max(120, halfW - 95), limY = Math.max(120, halfH - 80);
    const x = Math.max(-limX, Math.min(limX, s.at.x)), y = Math.max(-limY, Math.min(limY - 40, s.at.y));
    out[k] = { at: { x, y }, pts: s.pts.map((p) => ({ x: p.x + x - s.at.x, y: p.y + y - s.at.y })) };
  }
  return out;
}

/** Arka plan atmosferi: kap'ın boyutuna göre yerleşir; boyut değişince yeniden çağır. */
export function atmosferCiz(kap, dil, { serit = true, gorunum = "2d" } = {}) {
  const w = kap.clientWidth || 1600, h = kap.clientHeight || 1000;
  const k = Math.max(w / 1600, h / 1000);
  const S = sigdir(gorunum === "3d" ? SLOTS_3D : SLOTS_2D, w / k / 2, h / k / 2);
  const r = tohumlu(7);
  let toz = "";
  for (let i = 0; i < 170; i++) {
    const x = Math.round((r() - 0.5) * 1600), y = Math.round((r() - 0.5) * 1000);
    const s = Math.round((0.4 + r() * 1.3) * 10) / 10, o = Math.round((0.15 + r() * 0.5) * 100) / 100;
    if ((x / 460) ** 2 + (y / 320) ** 2 > 1) toz += `<circle cx="${x}" cy="${y}" r="${s}" fill="#f1e2c4" opacity="${o}"/>`;
  }
  const A = hub(S, "tl"), B = hub(S, "br"), C = hub(S, "tr"), Dd = hub(S, "bl");
  let svg = `<svg class="atm-svg" viewBox="-800 -500 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e0704f" stop-opacity=".55"/><stop offset=".5" stop-color="#f1e2c4" stop-opacity=".05"/><stop offset="1" stop-color="#f1e2c4" stop-opacity=".5"/></linearGradient><linearGradient id="g2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1e2c4" stop-opacity=".5"/><stop offset=".5" stop-color="#e0704f" stop-opacity=".05"/><stop offset="1" stop-color="#e0704f" stop-opacity=".55"/></linearGradient></defs>${toz}<line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="url(#g1)" stroke-width="1.4"/><line x1="${C.x}" y1="${C.y}" x2="${Dd.x}" y2="${Dd.y}" stroke="url(#g2)" stroke-width="1.4"/><g fill="none" stroke-width=".8">`;
  for (const [a, b] of BAGLAR) { const P = hub(S, a), Q = hub(S, b); svg += `<line x1="${P.x}" y1="${P.y}" x2="${Q.x}" y2="${Q.y}" stroke="${INK.s}" stroke-opacity=".22" stroke-dasharray="2 7"/>`; }
  KELIMELER.forEach((kw, i) => { svg += `<polyline class="atm-ciz" pathLength="1" stroke="${INK[kw.pole]}" stroke-opacity="${kw.pole === "x" ? 0.22 : 0.45}" points="${S[kw.slot].pts.map((p) => `${p.x},${p.y}`).join(" ")}" style="animation-delay:${i * 0.35}s"/>`; });
  svg += `</g>`;
  for (const kw of KELIMELER) {
    const s = S[kw.slot], c = INK[kw.pole], soz = kw.w[dil] || kw.w.tr, half = soz.length * 5.6;
    s.pts.forEach((p, j) => { svg += `<circle cx="${p.x}" cy="${p.y}" r="${j === 0 ? (kw.pole === "s" ? 4 : 3) : 2}" fill="${c}" opacity="${kw.pole === "x" ? 0.45 : 0.9}"/>`; });
    svg += `<text x="${s.at.x}" y="${s.at.y + 46}" text-anchor="middle" fill="${c}" fill-opacity="${kw.pole === "x" ? 0.38 : kw.pole === "s" ? 0.78 : 0.62}" stroke="#0b0607" stroke-opacity=".75" stroke-width="5" paint-order="stroke" style="font:italic ${kw.pole === "s" ? 25 : 22}px Fraunces,Georgia,serif;letter-spacing:.04em">${kacis(soz)}</text>`;
    if (kw.note) svg += `<text x="${s.at.x}" y="${s.at.y + 66}" text-anchor="middle" fill="${c}" fill-opacity=".32" style="font:10px 'Courier New',monospace;letter-spacing:.3em;text-transform:uppercase">${kacis(kw.note[dil] || kw.note.tr)}</text>`;
    if (kw.pole === "x") svg += `<line x1="${s.at.x - half}" y1="${s.at.y + 39}" x2="${s.at.x + half}" y2="${s.at.y + 39}" stroke="${c}" stroke-opacity=".65" stroke-width="1.6"/>`;
  }
  svg += `</svg>`;
  let seritHtml = "";
  if (serit) {
    const N = 22, SURE = 170;
    seritHtml = `<div class="atm-serit-kap" style="transform:translate(-50%,-50%) scale(${k.toFixed(4)})"><svg viewBox="0 0 1600 1000" aria-hidden="true"><path d="${SERIT_YOL}" fill="none" stroke="#ecd2b0" stroke-opacity=".06" stroke-width="96" stroke-linecap="round"/></svg>`;
    for (let i = 0; i < N; i++) {
      const [dosya, ad] = PORTRELER[i % PORTRELER.length];
      seritHtml += `<div class="atm-serit" style="offset-path:path('${SERIT_YOL}');animation-duration:${SURE}s;animation-delay:${(-(i * SURE) / N).toFixed(2)}s"><div class="atm-serit-kare"><img src="/app/atmosfer/${dosya}.webp" alt="" loading="lazy" draggable="false"></div><span>${kacis(ad)}</span></div>`;
    }
    seritHtml += `</div>`;
  }
  const r2 = tohumlu(31);
  let kirpis = "";
  for (const kw of KELIMELER) for (const p of S[kw.slot].pts.slice(0, 2)) {
    const d = Math.round(4 + r2() * 6), gec = -Math.round(r2() * 8);
    kirpis += `<span class="atm-kirpis" style="left:${50 + (p.x / 1600) * 100}%;top:${50 + (p.y / 1000) * 100}%;animation-duration:${d}s;animation-delay:${gec}s"></span>`;
  }
  const [ep, imza] = EPIGRAF[dil] || EPIGRAF.tr;
  kap.innerHTML = `<div class="atm-zemin"></div><div class="atm-bant"></div>${seritHtml}${svg}${kirpis}<div class="atm-hale"></div><div class="atm-gren"></div><div class="atm-vinyet"></div><figure class="atm-epigraf"><blockquote>${kacis(ep)}</blockquote><figcaption>${kacis(imza)}</figcaption></figure>`;
}

/** Masaların lambalarını ve baloncuklarını durumlara göre güncelle (yeniden çizmeden). */
export function durumlariUygula(kok, durumlar, dil) {
  const s = SOZ[dil] || SOZ.tr;
  for (const el of kok.querySelectorAll("[data-ajan]")) {
    const d = durumlar[el.dataset.ajan] || "idle";
    if (el.dataset.durum !== d) el.dataset.durum = d;
    const metin = d === "working" ? s.yaziyor : d === "thinking" ? s.dusunuyor : "";
    const b = el.querySelector(".balon, .m-durum b");
    if (b && b.textContent !== metin) b.textContent = metin;
  }
}

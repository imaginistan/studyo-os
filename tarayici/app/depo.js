// Stüdyo OS · tarayıcı sürümü · yerel depo (IndexedDB)
// Projeler, mesajlar ve öğrenilen ilkeler yalnız bu tarayıcıda durur.
// SPDX-License-Identifier: AGPL-3.0-or-later

const AD = "studyo-os";
const SURUM = 1;
let dbSoz = null;

function ac() {
  if (dbSoz) return dbSoz;
  dbSoz = new Promise((coz, red) => {
    const r = indexedDB.open(AD, SURUM);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("projeler")) db.createObjectStore("projeler", { keyPath: "id" });
      if (!db.objectStoreNames.contains("mesajlar")) {
        const s = db.createObjectStore("mesajlar", { keyPath: "id" });
        s.createIndex("proje", "projeId");
      }
      if (!db.objectStoreNames.contains("ilkeler")) {
        const s = db.createObjectStore("ilkeler", { keyPath: "id" });
        s.createIndex("ajan", "ajanId");
      }
    };
    r.onsuccess = () => coz(r.result);
    r.onerror = () => red(r.error);
  });
  return dbSoz;
}

function istek(r) {
  return new Promise((coz, red) => { r.onsuccess = () => coz(r.result); r.onerror = () => red(r.error); });
}

async function depo(ad, kip = "readonly") {
  const db = await ac();
  return db.transaction(ad, kip).objectStore(ad);
}

export const yeniId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export async function hepsi(ad) { return istek((await depo(ad)).getAll()); }
export async function koy(ad, kayit) { return istek((await depo(ad, "readwrite")).put(kayit)); }
export async function sil(ad, id) { return istek((await depo(ad, "readwrite")).delete(id)); }
export async function al(ad, id) { return istek((await depo(ad)).get(id)); }

export async function projeMesajlari(projeId) {
  const s = await depo("mesajlar");
  const l = await istek(s.index("proje").getAll(projeId));
  return l.sort((a, b) => a.zaman - b.zaman);
}

export async function projeyiSil(projeId) {
  for (const m of await projeMesajlari(projeId)) await sil("mesajlar", m.id);
  await sil("projeler", projeId);
}

export async function ajanIlkeleri(ajanId) {
  const s = await depo("ilkeler");
  const l = await istek(s.index("ajan").getAll(ajanId));
  return l.sort((a, b) => a.zaman - b.zaman);
}

/** Bütün atölyeyi tek JSON'a dök (yedek / başka cihaza taşıma). */
export async function disaAktar() {
  return { bicim: "studyo-os-tarayici", surum: 1, zaman: new Date().toISOString(), projeler: await hepsi("projeler"), mesajlar: await hepsi("mesajlar"), ilkeler: await hepsi("ilkeler") };
}

export async function iceAktar(veri) {
  if (!veri || veri.bicim !== "studyo-os-tarayici") throw new Error("bicim");
  for (const p of veri.projeler || []) await koy("projeler", p);
  for (const m of veri.mesajlar || []) await koy("mesajlar", m);
  for (const i of veri.ilkeler || []) await koy("ilkeler", i);
}

/** Tarayıcıdan verinin kendiliğinden silinmemesini iste. */
export async function kaliciIste() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch {}
  return false;
}

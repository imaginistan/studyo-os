/** Stüdyonun kapısı: kim girer, kim giremez. Çalıştır: npm test */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
// @ts-expect-error düz JavaScript: sunucu derlenmeden başlar
import { BASLIK, CEREZ, Kapi } from "../scripts/kapi.mjs";

const LAN = "192.168.1.5:3333";
const yeni = () => new Kapi({ dosya: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kapi-")), "telefon.json") });
const istek = (headers: Record<string, string> = {}, method = "GET", url = "/api/projects") => ({ method, url, headers: { host: "localhost:3333", ...headers } as Record<string, string> });

test("kendi sayfası ve tarayıcı dışı yerel istemci girer", () => {
  const k = yeni();
  assert.deepEqual(k.karar(istek(), "yerel"), { izin: "yerel" });
  assert.deepEqual(k.karar(istek({ origin: "http://localhost:3333", "sec-fetch-site": "same-origin" }, "POST"), "yerel"), { izin: "yerel" });
});

test("başka siteden gelen istek reddedilir", () => {
  const k = yeni();
  for (const h of [
    { origin: "https://baska.example" },
    { origin: "null" },
    { origin: "http://localhost:4000", "sec-fetch-site": "same-site" },
    { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors" },
    { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" },
    { host: "baska.example:3333" },
  ] as Record<string, string>[])
    assert.deepEqual(k.karar(istek(h, "GET"), "yerel"), { red: "yabanci" }, JSON.stringify(h));
});

test("dış bağlantıya tıklayıp sayfayı açmak serbest, çerçeveye almak değil", () => {
  const k = yeni();
  const h = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" };
  assert.deepEqual(k.karar(istek({ ...h, "sec-fetch-dest": "document" }, "GET", "/"), "yerel"), { izin: "yerel" });
  assert.deepEqual(k.karar(istek({ ...h, "sec-fetch-dest": "iframe" }, "GET", "/"), "yerel"), { red: "yabanci" });
  assert.deepEqual(k.karar(istek({ ...h, "sec-fetch-dest": "document" }, "GET", "/%61pi/projects"), "yerel"), { red: "yabanci" });
});

test("ağdan gelen istek hangi başlığı yazarsa yazsın yerel sayılmaz", () => {
  const k = yeni();
  const r = istek({ "x-forwarded-for": "127.0.0.1", [BASLIK]: "x:yerel" });
  assert.deepEqual(k.karar(r, "ag"), { red: "kod" });
  k.damgala(r, "cihaz");
  assert.equal(k.yerelMi(r.headers[BASLIK]), false);
  assert.equal(r.headers["x-forwarded-for"], undefined);
  k.damgala(r, "yerel");
  assert.equal(k.yerelMi(r.headers[BASLIK]), true);
  assert.equal(k.yerelMi(null), false);
});

test("eşleştirme: kod bir kez geçer, cihaz silinince kapı kapanır", () => {
  const k = yeni();
  assert.equal(k.esles("AAAAAAAA", "x"), null);
  const { deger } = k.yeniKod();
  const jeton = k.esles(`${deger.slice(0, 4).toLowerCase()}-${deger.slice(4)}`, "iPhone");
  assert.ok(jeton);
  assert.equal(k.esles(deger, "x"), null);
  const r = istek({ host: LAN, cookie: `a=b; ${CEREZ}=${jeton}` });
  assert.deepEqual(k.karar(r, "ag"), { izin: "cihaz" });
  assert.deepEqual(k.karar(istek({ host: LAN, cookie: `${CEREZ}=${jeton}`, origin: "https://baska.example" }, "POST"), "ag"), { red: "yabanci" });
  assert.ok(!fs.readFileSync(k.dosya, "utf8").includes(jeton));
  assert.deepEqual(new Kapi({ dosya: k.dosya }).karar(r, "ag"), { izin: "cihaz" });
  k.cihazSil(k.ozetle().cihazlar[0].id);
  assert.deepEqual(k.karar(r, "ag"), { red: "kod" });
});

test("on yanlış denemede kod yanar", () => {
  const k = yeni();
  const { deger } = k.yeniKod();
  for (let i = 0; i < 10; i++) assert.equal(k.esles("22222222", "x"), null);
  assert.equal(k.esles(deger, "x"), null);
});

test("sunucu kurulumunda kendi alan adı girer, yabancı site giremez", () => {
  const k = yeni();
  const h = { host: "oda.example" };
  assert.deepEqual(k.karar(istek({ ...h, origin: "https://oda.example" }, "POST"), "vekil"), { izin: "vekil" });
  assert.deepEqual(k.karar(istek({ ...h, origin: "https://baska.example" }, "POST"), "vekil"), { red: "yabanci" });
});

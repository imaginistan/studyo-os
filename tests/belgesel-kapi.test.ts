/** Belgesel kapılarının kuralları. Çalıştır: npm test */
import assert from "node:assert/strict";
import { test } from "node:test";
import { claimStatus, cutHash, cutProblems, factProblems, filmHash, filmProblems, independentSources, rightsProblems, segmentHash, sourceProblems } from "../lib/documentary/gates";
import { parseClaims, parseCut, parseFacts, parseTranscript } from "../lib/documentary/parse";
import type { Claim, DeskState, Material, Segment, Source } from "../lib/documentary/types";

let n = 0;
const src = (publisher: string, ref: string, seen = true): Source => ({ id: `k${++n}`, title: "t", publisher, ref, kind: "ikincil", seen });
const claim = (sources: Source[], p: Partial<Claim> = {}): Claim => ({ id: "c1", no: 1, text: "Fabrika 1974'te kapandı.", sources, note: "", resolution: null, ...p });
const mat = (p: Partial<Material> = {}): Material => ({
  id: "m1", no: 1, kind: "roportaj", title: "Röportaj", file: "a.mp4", media: "video", durationSec: 60, person: "Ayşe", consent: true, consentRef: "imzalı form",
  license: "kendi", licenseRef: "", aiGenerated: false, excluded: false, transcript: [], transcriptState: "yok", ...p,
});
const seg = (p: Partial<Segment> = {}): Segment => ({ id: "g1", kind: "kart", ref: "", in: 0, durSec: 5, narration: "Fabrika 1974'te kapandı.", caption: "", claims: ["c1"], opinion: false, ...p });
const two = () => [src("Resmî Gazete", "https://resmi.example/1"), src("Yerel Arşiv", "Kutu 12, s. 4")];
const state = (p: Partial<DeskState> = {}): DeskState => ({
  topic: "", tasks: {}, card: null, claims: [claim(two())], materials: [mat()], noMaterial: false, gates: { kaynak: null, haklar: null }, skipExtra: false, segments: [seg()],
  facts: { results: {}, asked: [], approvedHash: null }, color: null, musicId: null, film: null, finalApproval: null, render: null, parsed: {}, parseError: {}, ...p,
});
const codes = (x: { code: string }[]) => x.map((y) => y.code);

test("kurucunun görmediği kaynak sayılmaz", () => {
  assert.equal(claimStatus(claim([src("A", "https://a.example", false), src("B", "https://b.example", false)])), "acik");
  assert.equal(claimStatus(claim(two())), "dogrulandi");
});

test("aynı yayıncı ya da aynı site tek kaynaktır", () => {
  assert.equal(independentSources([src("Ajans", "https://a.example/1"), src("AJANS", "https://b.example/2")]), 1);
  assert.equal(independentSources([src("A", "https://www.x.example/1"), src("B", "https://x.example/2")]), 1);
  // Üçüncü kaynak ilk ikisini birbirine bağlar
  assert.equal(independentSources([src("A", "https://x.example"), src("B", "https://y.example"), src("A", "https://y.example/3")]), 1);
});

test("atıf en az bir görülmüş kaynak ister; çıkarılan iddia kapıyı tutmaz ama tek başına yetmez", () => {
  assert.equal(claimStatus(claim([], { resolution: "atif" })), "acik");
  assert.equal(claimStatus(claim([src("A", "x")], { resolution: "atif" })), "atif");
  assert.deepEqual(codes(sourceProblems(state({ claims: [claim([], { resolution: "cikar" })] }))), ["iddia_yok"]);
});

test("rıza ve lisans", () => {
  assert.deepEqual(rightsProblems(state()), []);
  assert.deepEqual(codes(rightsProblems(state({ materials: [mat({ consentRef: " " })] }))), ["riza_eksik"]);
  assert.deepEqual(codes(rightsProblems(state({ materials: [mat({ kind: "arsiv", person: "", license: "kamu_mali" })] }))), ["lisans_eksik"]);
  assert.deepEqual(codes(rightsProblems(state({ materials: [] }))), ["malzeme_yok"]);
  assert.deepEqual(rightsProblems(state({ materials: [], noMaterial: true })), []);
});

test("bölüm iddiasız, açık iddiayla ya da atıfsız geçemez", () => {
  assert.deepEqual(cutProblems(state()), []);
  assert.deepEqual(codes(cutProblems(state({ segments: [seg({ claims: [] })] }))), ["bolum_iddiasiz"]);
  assert.deepEqual(codes(cutProblems(state({ claims: [claim([])] }))), ["bolum_acik_iddia"]);
  const atif = { claims: [claim([src("A", "x")], { resolution: "atif" as const })] };
  assert.deepEqual(codes(cutProblems(state(atif))), ["bolum_atifsiz"]);
  assert.deepEqual(cutProblems(state({ ...atif, segments: [seg({ narration: "Tanıklara göre fabrika 1974'te kapandı." })] })), []);
  assert.deepEqual(codes(cutProblems(state({ ...atif, segments: [seg({ narration: "Görevliler fabrikayı 1974'te kapattı." })] }))), ["bolum_atifsiz"]);
});

test("yorum da denetlenir; bölüm değişince denetim düşer", () => {
  const s = state({ segments: [seg({ claims: [], opinion: true })] });
  assert.deepEqual(codes(factProblems(s)), ["bolum_denetim"]);
  s.facts.results.g1 = { ok: true, note: "", by: "ajan", hash: segmentHash(s.segments[0], s) };
  assert.deepEqual(factProblems(s), []);
  s.segments[0].narration += " Hiç açılmadı.";
  assert.deepEqual(codes(factProblems(s)), ["bolum_denetim"]);
});

test("kaynak geri çekilince kurgunun parmak izi ve film geçersizleşir", () => {
  const s = state();
  s.facts.results.g1 = { ok: true, note: "", by: "ajan", hash: segmentHash(s.segments[0], s) };
  s.film = { mediaId: "f", hash: filmHash(s), qc: [], at: "" };
  assert.deepEqual(filmProblems(s), []);
  const before = cutHash(s);
  s.claims[0].sources[0].seen = false;
  assert.notEqual(cutHash(s), before);
  assert.ok(codes(filmProblems(s)).includes("iddia_acik") && codes(filmProblems(s)).includes("teknik"));
});

test("ajan blokları ve bozuk satırlar", () => {
  const c = parseClaims('Not\n```iddialar\n[{"iddia":"Fabrika 1974\'te kapandı.","kaynaklar":[{"baslik":"Tutanak","yayinci":"Arşiv","adres":"Kutu 3","tur":"Birincil"}]},{"iddia":4},{"yok":1}]\n```');
  assert.equal(c.length, 1);
  assert.equal(c[0].sources[0].kind, "birincil");
  const t = parseClaims("| # | İddia | Kaynak | Kaynak türü |\n|---|---|---|---|\n| 1 | Köprü 1931'de açıldı | [Gazete](https://g.example/a) | ikincil |");
  assert.equal(t[0].text, "Köprü 1931'de açıldı");
  assert.equal(t[0].sources[0].ref, "https://g.example/a");
  assert.deepEqual(parseCut('```kurgu\n[{"gorunum":"M1","bas":2,"sure":9,"iddialar":["iddia 1",2]}]\n```')[0].iddialar, [1, 2]);
  assert.deepEqual(parseFacts('```denetim\n[{"bolum":1,"sonuc":"uygun"},{"bolum":2,"sonuc":"uygun değil","not":"x"},{"bolum":3,"sonuc":"sorunlu"}]\n```').map((r) => r.ok), [true, false, false]);
});

test("deşifre: SRT, zaman damgalı ve düz metin", () => {
  assert.deepEqual(parseTranscript("1\n00:00:01,500 --> 00:00:03,000\nMerhaba İğdır\n", 10), [{ start: 1.5, end: 3, text: "Merhaba İğdır" }]);
  assert.equal(parseTranscript("[00:05] bir\n[01:10] iki", 90)[1].start, 70);
  assert.equal(parseTranscript("[0:03.5] bir", 9)[0].start, 3.5);
  assert.deepEqual(parseTranscript("düz metin", 42), [{ start: 0, end: 42, text: "düz metin" }]);
});

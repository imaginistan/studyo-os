/** Belgesel Masası'nın ajanlara verdiği talimatlar. */
import { claimStatus, independentSources } from "./gates";
import type { DeskState, Material } from "./types";

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n…(kısaltıldı)` : s);

const STATUS = {
  dogrulandi: "DOĞRULANDI",
  atif: "ATIFLA: filmde yalnızca 'X'e göre / iddia ediliyor' diye geçer",
  acik: "AÇIK: kullanılamaz",
  cikarildi: "ÇIKARILDI: kullanılamaz",
} as const;

export const claimList = (s: DeskState) =>
  s.claims
    .map((c) => {
      const src = c.sources.map((k) => `${k.title}${k.publisher ? `, ${k.publisher}` : ""}${k.seen ? " (görüldü)" : " (görülmedi)"}`).join("; ");
      return `${c.no}. ${c.text} [${STATUS[claimStatus(c)]}; bağımsız kaynak: ${independentSources(c.sources)}${src ? `; ${src}` : ""}]`;
    })
    .join("\n") || "(henüz iddia yok)";

const materialLine = (m: Material, budget: number) =>
  `M${m.no} · ${m.kind} · "${m.title}"${m.person ? ` · ${m.person}` : ""} · ${m.media}${m.durationSec ? ` · ${clock(m.durationSec)} (${m.durationSec.toFixed(1)} sn)` : ""}` +
  (m.transcript.length ? `\n${clip(m.transcript.map((c) => `  [${c.start.toFixed(1)}-${c.end.toFixed(1)}] ${c.text}`).join("\n"), budget)}` : "");

export const materialList = (s: DeskState) => {
  const used = s.materials.filter((m) => !m.excluded);
  return used.map((m) => materialLine(m, Math.max(1500, Math.floor(40_000 / used.length)))).join("\n") || "(malzeme yok)";
};

export const BRIEFS = {
  soru: (topic: string) =>
    `Kurucunun belgesel konusu:\n"""\n${topic}\n"""\n\nBu konudan bir film sorusu çıkar. Şu başlıklarla yaz:\n1. Soru: tek cümle, cevabını henüz bilmediğimiz bir soru.\n2. Bakış açımız: kimin yanından, neden bakıyoruz.\n3. Bizi haksız çıkaracak kanıt: ne bulursak bakış açımızı değiştiririz.\n4. Eksik ses: kim konuşmuyor, konuşmanın ona bedeli ne.\n5. Elimizde olması gerekenler: tanık, belge, mekân.\n6. Araştırılacak iddialar: doğruluğu denetlenmesi gereken 5-10 cümle.`,
  arastirma: (question: string, s: DeskState) =>
    `Belgeselin onaylanmış sorusu:\n"""\n${clip(question, 6000)}\n"""\n\n${s.claims.length ? `Masadaki iddialar:\n${claimList(s)}\n\nAçık olanlara yeni bağımsız kaynak ara, eksik önemli iddiaları ekle. Var olan bir iddiaya kaynak eklerken cümlesini aynen yaz.\n\n` : ""}Filmin dayanacağı iddiaları çıkar. Kurallar:\n- Her iddia tek bir olguyu söyler ve yanlışlanabilir.\n- Her iddiaya en az iki BAĞIMSIZ kaynak ara: aynı ajans haberini tekrarlayan iki site tek kaynaktır. Birincil kaynağı (belge, kayıt, tanık, resmî veri) öne koy.\n- Web aramasıyla gerçekten bulduğun kaynağı yaz. Aracın yoksa ya da bulamadıysan "kaynaklar" listesini boş bırak ve nerede aranacağını "not" alanına yaz. Kaynak ya da adres uydurma.\n- Görüşümüze ters düşen en az iki iddiayı da listele.\n- Kaynağı doğrulandı ilan etme; kurucu her kaynağı açıp kendisi işaretleyecek.\n\nKısa bir değerlendirmeden sonra en sona yalnızca şu bloğu ekle:\n\`\`\`iddialar\n[{"iddia":"...","not":"...","kaynaklar":[{"baslik":"...","yayinci":"kurum ya da yayın","adres":"https://... ya da arşiv künyesi","tur":"birincil|ikincil|ucuncul"}]}]\n\`\`\``,
  itiraz: (question: string, s: DeskState) =>
    `Belgeselin sorusu:\n"""\n${clip(question, 5000)}\n"""\n\nİddia tablosu:\n${claimList(s)}\n\nBu filme itiraz et (antitez). Nerede görmek istediğimizi görüyoruz, hangi kanıt bizi zorluyor, kimin sesi eksik, hangi anlatım klişesine düşmek üzereyiz? Ardından en güçlü karşı filmi iki cümleyle kur: aynı kanıtla tam tersini savunan belgesel ne derdi?\n\nÇekilen kısıt kartı (${s.card?.no ?? "-"}): ${s.card?.kart ?? "(kart yok)"}\nBu kartın bu filme nasıl uygulanacağını tek somut öneriyle yaz. Olgu ekleme; yalnızca tablodakilere dayan.`,
  tretman: (question: string, objection: string, s: DeskState) =>
    `Belgeselin sorusu:\n"""\n${clip(question, 4000)}\n"""\n\nİtiraz:\n"""\n${clip(objection, 5000)}\n"""\n\nKullanılabilir iddialar:\n${claimList(s)}\n\nBelgesel tretmanını yaz: soru ile itirazın sentezi. Bölüm bölüm ilerle; her bölümde ne gördüğümüzü, ne duyduğumuzu ve hangi iddia numarasına dayandığını [iddia 3] biçiminde belirt. Yalnızca DOĞRULANDI ve ATIFLA iddiaları kullan; atıflı olanı "X'e göre" diye yaz. Bilinmeyeni doldurma, boşluğu filmin parçası yap. Kısıt kartı: ${s.card?.kart ?? "yok"}\nEn sona çekim ve röportaj listesi ekle: kime ne sorulacak, hangi belge bulunacak.`,
  ek_sahne: (role: string, treatment: string, s: DeskState) =>
    `Belgesel tretmanı:\n"""\n${clip(treatment, 7000)}\n"""\n\nEldeki malzeme:\n${clip(materialList(s), 6000)}\n\n${role}\nGerçek bir olayı olmuş gibi yeniden canlandırma; tanınabilir gerçek kişi yüzü önerme. Yapay görüntü filmde ekranda etiketlenir.`,
  kurgu: (treatment: string, extras: string, images: string, s: DeskState) =>
    `Onaylanmış tretman:\n"""\n${clip(treatment, 8000)}\n"""\n${extras ? `\nEk sahne notları:\n"""\n${clip(extras, 4000)}\n"""\n` : ""}\nMalzeme (kod, süre, zaman kodlu deşifre):\n${materialList(s)}\n\nGörseller:\n${images || "(yok)"}\n\nİddialar:\n${claimList(s)}\n\nKaba kurguyu çıkar. Kurallar:\n- "gorunum": malzeme kodu (M1), görsel kodu (G1) ya da KART (düz zeminde yazı).\n- "bas": malzemenin kaçıncı saniyesinden girileceği; "sure": bölümün saniyesi. Röportajda cümle ortasından kesme; deşifredeki zamanları kullan.\n- "anlatim": dış ses metni (gerekmiyorsa boş). Röportaj konuşurken anlatım yazma.\n- "yazi": ekran yazısı (KART için zorunlu).\n- "iddialar": bölümde geçen, röportajda söylenenler dahil, her olgunun iddia numarası. Hiç olgu yoksa boş bırak ve "yorum": true yaz.\n- AÇIK ve ÇIKARILDI iddiaları kullanma. ATIFLA iddiayı "X'e göre" ya da "iddia ediliyor" diye söyle.\n- Tabloda olmayan yeni bir olgu yazma.\n\nKurgu fikrini iki cümleyle anlat, sonra yalnızca şu bloğu ekle:\n\`\`\`kurgu\n[{"gorunum":"M1","bas":0,"sure":12,"anlatim":"","yazi":"","iddialar":[1],"yorum":false}]\n\`\`\``,
  denetim: (segments: string, s: DeskState) =>
    `Olgu denetçisi olarak çalışıyorsun. Kurguyu yapan ajanın lehine düşünme; yanlış bulmaya çalış.\n\nİddia tablosu:\n${claimList(s)}\n\nKurgu bölümleri:\n${segments}\n\nHer bölüm için sor: Söylenen her olgu bölümün bağlı olduğu iddialarda var mı? Metin iddiadan fazlasını söylüyor mu (kesinlik, sayı, neden-sonuç)? "Yorum" denmiş ama içinde olgu var mı? Röportajdaki söz bağlamından koparılmış mı?\nBir sorun varsa "sorunlu" de ve notta tam olarak hangi sözün neden sorunlu olduğunu yaz. Emin değilsen "sorunlu" de. Bütün bölümleri listele.\n\nEn sona yalnızca şu bloğu ekle:\n\`\`\`denetim\n[{"bolum":1,"sonuc":"uygun|sorunlu","not":"..."}]\n\`\`\``,
  renk: (treatment: string) =>
    `Belgesel tretmanı:\n"""\n${clip(treatment, 5000)}\n"""\n\nBu film için tek bir renk reçetesi ver. Belge niteliğini bozma: ten rengi ve arşiv dokusu inandırıcı kalsın. Gerekçeni iki cümleyle yaz, sonra yalnızca şu bloğu ekle (kontrast 0.7-1.4, doygunluk 0-1.6, parlaklik -0.15 ile 0.15, sicaklik -0.3 ile 0.3):\n\`\`\`renk\n{"kontrast":1.05,"doygunluk":0.85,"parlaklik":0,"sicaklik":0.05}\n\`\`\``,
  muzik: (treatment: string) =>
    `Belgesel tretmanı:\n"""\n${clip(treatment, 5000)}\n"""\n\nBu film için tek bir müzik öner. Müzik seyirciye ne hissedeceğini söylemesin; sözün altında kalsın, sessizliğe yer açsın. Müzik gerekmiyorsa bunu söyle ve blok ekleme.`,
  dagitim: (question: string, treatment: string, duration: number) =>
    `Biten belgesel (${clock(duration)}):\nSoru:\n"""\n${clip(question, 2500)}\n"""\nTretman:\n"""\n${clip(treatment, 4000)}\n"""\n\nDağıtım planını çıkar: festival ve gösterim yolu, tanıkların topluluğuna geri gösterim, çevrimiçi yayın, kısa kesitler. Tanıtım metnine filmde olmayan olgu ekleme; atıflı iddiayı kesin bilgi gibi yazma. Güncelliğinden emin olmadığın tarih ve ücretleri [DOĞRULANACAK] diye işaretle. Yayından önce konuşan kişilere haber verme adımını da yaz.`,
};

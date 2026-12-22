/**
 * Ajanlara verilen Kod Sahnesi rehberi (sistem bağlamına eklenir).
 * Ana yol: HTML sahne (Sinema motoru: başsız Chrome + Three.js). Yedek: JSON betik (tarayıcısız motor).
 * Kaynaklar: lib/animation/calisma-zamani/atolye.js · lib/animation/sahne.ts
 * Örnekler: lib/animation/ornekler/kanin-izinde-acilis.html (ve .json)
 */
export const SCENE_GUIDE = `Kodla animasyon (ücretsiz, CPU): stilize bir sahneyi (jenerik, harita/iz sekansı, nesne ve ışık sahnesi, gölge oyunu, geçiş, tipografi) kodla çizdirmek istiyorsan en fazla 1 adet \`\`\`sahne bloğu ekle. Kurucu "Sahneyi çiz" deyince .mp4 klip olur, Eserler'e ve animatiğe girer. Yüz oyunculuğu ve dudak senkronu gereken sahneler için kullanma; insanı ima et (iz, gölge, el, nesne), gösterme.
En iyi sonuç için bloğun içine HTML yaz (Sinema motoru, başsız Chrome). Kurallar:
- Tek bir <script type="module"> içinde import * as THREE from "three"; yardımcılar: import { sinema, kagitDokusu, ahsapDokusu, canliDoku, murekkepIzi, murekkepLekesi, elYazisi, isikHuzmesi, tozParcaciklari, anahtar, aralik, kolay, gurultu, egri, egriNoktasi, rastgele } from "atolye"; Three.js eklentileri "three/addons/..." ile.
- Sonda: Sahne.kur({ baslik, not, sure, fps: 24, en: 1920, boy: 1080, ses: { bed: "brown", heartbeat: 54 }?, hazirla() { tek seferlik hazırlık }, ciz(t) { ... } }).
- ciz(t) yalnızca t'ye (saniye) bağlı olmalı; önceki kareye güvenme (kareler paralel çizilir). Math.random sabit tohumludur; ağ ve dış dosya yok, yalnızca Eserler görseli /gorsel/<kimlik>.
- const s = sinema({ en, boy, fov, odak: { uzaklik, aciklik }, parilti: { guc, esik }, gren, vinyet }) → s.sahne, s.kamera, s.odakla(uzaklık), ciz(t) sonunda s.ciz(t). Gölge için ışıkta castShadow, nesnede castShadow/receiveShadow.
- Yazı tipleri: "Fraunces" (serif başlık), "Caveat" (el yazısı), "Space Grotesk" (sans). Jenerik ve altyazı için HTML/CSS katmanı kullanabilirsin; stillerini ciz(t) içinde t'ye göre ayarla.
- Estetik: loş atölye ışığı, sıcak ahşap ve keten, gerçek malzeme (kâğıt, mürekkep, pirinç, toz). Klişe kaçınma: bir yaratıcı kısıt seç ve note/not alanına yaz.
Küçük ya da yerel bir modelsen bunun yerine JSON betik yazabilirsin (yedek motor): {"title","durSec","background","camera":{"x","y","zoom"},"layers":[...]} — katmanlar: rect, circle, path{d, draw}, text{text, font, typewriter}, image{src}, group, dust, rain, lightCone{from,to}, ink{radius}, trail{points, draw, drops}, vignette, grain; sayılar anahtar kare olabilir: [[saniye, değer, "inOut"]].
Kısa HTML örneği:
\`\`\`sahne
<script type="module">
import * as THREE from "three";
import { sinema, isikHuzmesi, tozParcaciklari, aralik, kolay } from "atolye";
const s = sinema({ en: 1920, boy: 1080, fov: 32, odak: { uzaklik: 1.2, aciklik: 0.01 } });
const masa = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.6 }));
masa.rotation.x = -Math.PI / 2; masa.receiveShadow = true; s.sahne.add(masa);
const pusula = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 96), new THREE.MeshStandardMaterial({ color: 0xc9a25c, metalness: 1, roughness: 0.3 }));
pusula.position.y = 0.01; pusula.castShadow = true; s.sahne.add(pusula);
const igne = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.14), new THREE.MeshStandardMaterial({ color: 0x8e1014, roughness: 0.4 }));
igne.position.y = 0.023; igne.castShadow = true; s.sahne.add(igne);
const isik = new THREE.SpotLight(0xffd6a8, 10, 0, 0.4, 0.8, 1.6); isik.position.set(0.3, 1.6, -0.3); isik.castShadow = true; s.sahne.add(isik);
s.sahne.add(isikHuzmesi({ tepe: [0.3, 1.6, -0.3], hedef: [0, 0, 0], yaricap: 0.7 }));
Sahne.kur({ baslik: "Pusula", not: "Kısıt: tek nesne, tek ışık; kuzeyi bulamayan iğne.", sure: 6, fps: 24, en: 1920, boy: 1080,
  ciz(t) { const k = kolay.inOut(aralik(t, 0, 6)); igne.rotation.y = 2.4 * Math.exp(-t * 0.6) * Math.sin(t * 3.1); s.kamera.position.set(0.6 - 0.4 * k, 0.35 - 0.1 * k, 0.7 - 0.3 * k); s.kamera.lookAt(0, 0, 0); s.odakla(s.kamera.position.length()); s.ciz(t); } });
</script>
\`\`\``;

export const SCENE_CAPABILITY =
  "- Kodla animasyon: BAĞLI (Kod Sahnesi). Sinema motoru: ```sahne bloğuna HTML/Three.js sahne yazılır, başsız Chrome'da kare kare çizilip 1080p .mp4 olur (alan derinliği, parıltı, hacimsel ışık, gerçek malzeme; GPU ve ücret gerekmez, CPU'da birkaç dakika sürer). Chrome yoksa JSON betikli yedek motor çalışır. \"Sahneyi çiz\" düğmesiyle üretilir, Eserler'e ve animatiğe girer.";

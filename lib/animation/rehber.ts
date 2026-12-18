/**
 * Ajanlara verilen Kod Sahnesi rehberi (sistem bağlamına eklenir). Kısa tutulur: yerel küçük modeller de yazabilmeli.
 * Tam şema: lib/animation/sahne.ts · örnek: lib/animation/ornekler/kanin-izinde-acilis.json
 */
export const SCENE_GUIDE = `Kodla animasyon (ücretsiz, CPU): stilize bir sahneyi (jenerik, harita/iz sekansı, gölge oyunu, geçiş, tipografi, ışık ve doku) kare kare kodla çizdirmek istiyorsan en fazla 1 adet \`\`\`sahne bloğu ekle. İçi tek bir JSON nesnesi olsun; kurucu "Sahneyi çiz" deyince .mp4 klip olur ve animatik kurgusuna girer. Yüz oyunculuğu ve dudak senkronu gereken sahneler için bunu kullanma.
Kurallar: tuval 16:9 → 1280×720 (9:16 → 720×1280), süre en çok 120 sn. Sayısal alanlar sabit sayı ya da anahtar kare olabilir: [[saniye, değer, "in"|"out"|"inOut"|"sine"|"outBack"|"step"], ...]. Ortak alanlar: start, end, fadeIn, fadeOut, x, y, scale, rotate, opacity, blur, depth (0 ekrana yapışık, 1 dünya; kamera paralaksı), blend.
Katman türleri: rect{w,h,rx,fill,stroke} · circle{r} · path{d (SVG yolu), stroke, strokeWidth, draw 0→1} · text{text, font serif|sans|hand|mono, size, weight, letterSpacing, typewriter 0→1} · image{src: Eserler'deki görselin kimliği, w, h} · group{children} · dust{count, area[x,y,w,h], drift[vx,vy]} · rain{count, angle, speed} · lightCone{from[x,y], to[x,y], spread, intensity, flicker} · ink{radius, rough, color} · trail{points[[x,y]...], width, color, draw 0→1, drops, jitter} · vignette{strength} · grain{amount}.
Kök: title, durSec, fps (24), aspect, background, fadeIn, fadeOut, camera{x, y, zoom, rotate, shake}, layers[], sound{bed: brown|pink|none, heartbeat: BPM}, note (hangi kısıt, hangi itiraz).
Örnek:
\`\`\`sahne
{"title":"Eşik","durSec":6,"background":"#0d0a08","fadeIn":0.8,"camera":{"zoom":[[0,1.15],[6,1,"inOut"]]},"layers":[{"type":"lightCone","from":[640,-80],"to":[640,420],"spread":320,"intensity":0.35,"flicker":0.3},{"type":"trail","points":[[200,600],[500,520],[800,560],[1080,430]],"color":"#8e1014","width":4,"draw":[[0.5,0],[5,1,"inOut"]],"drops":30},{"type":"text","depth":0,"x":640,"y":120,"text":"EŞİK","font":"serif","size":64,"typewriter":[[3,0],[4.5,1]]},{"type":"vignette","depth":0,"strength":0.7},{"type":"grain","depth":0,"amount":0.1}],"note":"Kısıt: yalnızca ışık ve iz."}
\`\`\``;

export const SCENE_CAPABILITY =
  "- Kodla animasyon: BAĞLI (Kod Sahnesi: JSON betik → SVG → resvg → FFmpeg; GPU, tarayıcı ve ücret gerekmez). ```sahne bloğuyla yazılır, \"Sahneyi çiz\" düğmesiyle .mp4 olur ve Eserler'e, oradan animatiğe girer. Jenerik, harita/iz, gölge oyunu, ışık-doku ve tipografi sahneleri için.";

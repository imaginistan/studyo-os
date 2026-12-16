/**
 * Atölye Odağı: ilk karşılamada seçilen meslek paketi.
 *
 * Bir paket seçildiğinde:
 *  - seçim workspaces.focus sütununa (SQLite) yazılır,
 *  - paketin odaları atölyede öne alınır (layout `priority`),
 *  - paketin skill'leri o odaların ajanlarında öncelik kazanır (context → skillsSection boost),
 *  - örnek proje (yoksa) açılır, ritmi ayarlanır ve Baş Yönetmen mesleğe özel bir karşılama yazar.
 * "serbest" = Şimdilik Geç (Serbest Atölye): hiçbir şey değişmez, panel bir daha kendiliğinden açılmaz.
 */
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { bootstrap } from "@/lib/bootstrap";
import { emit } from "./events";

export type FocusId = "director" | "journalist" | "producer" | "publisher";
export type FocusValue = FocusId | "serbest";

export interface FocusPack {
  id: FocusId;
  title: string;
  tagline: string;
  /** Öne alınan departman odaları (agents.json'daki id'ler) */
  rooms: string[];
  /** Etkinleşen skill dosyaları (skills/*.md, uzantısız) */
  skills: string[];
  mode: "AUTEUR" | "YAYIN";
  sample: { title: string; type: "film" | "animation" | "short_social" | "magazine" };
  /** Kartta görünen kısa maddeler */
  bullets: string[];
  welcome: string;
}

export const FOCUS_PACKS: FocusPack[] = [
  {
    id: "director",
    title: "Bağımsız Yönetmen",
    tagline: "Senaryodan çekim listesine, kısa filmini masaya yatır.",
    rooms: ["writers", "visuals"],
    skills: ["fountain-senaryo", "sinematografi-shotlist", "isik-atmosfer"],
    mode: "AUTEUR",
    sample: { title: "Örnek Kısa Film: Son Vapur", type: "film" },
    bullets: ["Senaryo ve Animasyon odaları önde", "Fountain, shot list, ışık ve atmosfer", "Auteur · Derinlik ritmi"],
    welcome: [
      "**Hoş geldin, masan hazır.**",
      "",
      "Senaryo ve Animasyon odalarını öne aldım; Baş Senarist Fountain formatında, Görüntü Yönetmeni çekim listesiyle, Işık ve Atmosfer ekibi de renk ve gölgeyle çalışacak. Ritim **Auteur (Derinlik)**: acele yok, alt metin önemli.",
      "",
      "Örnek proje olarak **Son Vapur**'u açtım: gece yarısı son vapurda karşılaşan iki yabancı. İstersen buradan başla:",
      "- \"Son Vapur için 3 sahnelik bir kısa film senaryosu yaz, Fountain formatında.\"",
      "- \"İlk sahnenin çekim listesini ve ışık planını çıkar.\"",
      "- \"Son Vapur'un 30 saniyelik fragman planını yap.\"",
    ].join("\n"),
  },
  {
    id: "journalist",
    title: "Araştırmacı Gazeteci",
    tagline: "Kaynağı doğrula, kronolojiyi kur, üç formatta yayınla.",
    rooms: ["magazine", "writers"],
    skills: ["kaynak-dogrulama", "coklu-format-yayin", "kultur-dergisi-editoryal"],
    mode: "AUTEUR",
    sample: { title: "Örnek Araştırma Dosyası: Kaybolan Bostanlar", type: "magazine" },
    bullets: ["Kültür Dergisi ve Araştırma odaları önde", "Kaynak doğrulama, kronoloji çıkarma", "Haber + bülten + podcast akışı"],
    welcome: [
      "**Hoş geldin, masan hazır.**",
      "",
      "Kültür Dergisi masasını ve Araştırmacı & Arşivci'nin bulunduğu odayı öne aldım. Her iddia önce bir kaynak tablosuna girecek, iki bağımsız teyit olmadan metne girmeyecek. Biten dosya haber, e-posta bülteni ve podcast bölümü olarak üç formata dönüşür.",
      "",
      "Örnek proje: **Kaybolan Bostanlar**, şehir bostanlarının son 20 yılı. İstersen buradan başla:",
      "- \"Kaybolan Bostanlar için iddia ve kaynak tablosu çıkar.\"",
      "- \"Konunun 2005'ten bugüne kronolojisini hazırla.\"",
      "- \"Dosyayı bülten ve 10 dakikalık podcast metnine uyarla.\"",
    ].join("\n"),
  },
  {
    id: "producer",
    title: "Film Yapımcısı",
    tagline: "Döküm, takvim, bütçe ve fon sunumu tek masada.",
    rooms: ["production", "council"],
    skills: ["sahne-dokumu", "pitch-deck-fon", "gatekeeper-butce-revizyon"],
    mode: "AUTEUR",
    sample: { title: "Örnek Yapım Dosyası: Kıyı Kasabası", type: "film" },
    bullets: ["Yapım ve Konsey odaları önde", "Sahne dökümü, festival/fon sunumu", "Gatekeeper bütçe ve revizyon kontrolü"],
    welcome: [
      "**Hoş geldin, masan hazır.**",
      "",
      "Yapım ve Planlama ile Yaratıcı Konsey'i öne aldım. 1. Yönetmen Yardımcısı sahne dökümünü, Yapımcı (Gatekeeper) bütçeyi ve revizyon sayısını takip edecek; ücretli bir üretimden önce her zaman tutarı sorup onayını bekleyecek.",
      "",
      "Örnek proje: **Kıyı Kasabası**, kışın boşalan bir sahil kasabasında geçen uzun metraj. İstersen buradan başla:",
      "- \"Kıyı Kasabası'nın ilk 5 sahnesi için döküm kartlarını çıkar.\"",
      "- \"Bir ortak yapım fonu için 12 sayfalık pitch deck taslağı hazırla.\"",
      "- \"Düşük bütçeli bir çekim takvimi ve bütçe tablosu öner.\"",
    ].join("\n"),
  },
  {
    id: "publisher",
    title: "Bağımsız Dergi Yayıncısı",
    tagline: "Manifestonu yaz, sayını planla, haftalık ritimde yayınla.",
    rooms: ["magazine"],
    skills: ["kultur-dergisi-editoryal", "dergi-manifestosu", "coklu-format-yayin"],
    mode: "YAYIN",
    sample: { title: "Örnek Dergi Sayısı: Sayı 01 — Şehrin Sesleri", type: "magazine" },
    bullets: ["Kültür Dergisi ve Yayın Masası önde", "Editoryal yöntem ve dergi manifestosu", "Yayın · Ritim (en fazla 2 revizyon)"],
    welcome: [
      "**Hoş geldin, masan hazır.**",
      "",
      "Kültür Dergisi ve Yayın Masası'nı öne aldım. Genel Yayın Yönetmeni editoryal yöntemle, Mizanpaj ve Dağıtım ekibi haftalık ritimle çalışacak. Ritim **Yayın**: keskin, en fazla 2 revizyonda kilit.",
      "",
      "Örnek proje: **Sayı 01 — Şehrin Sesleri**. İstersen buradan başla:",
      "- \"Dergimiz için bir sayfalık manifesto taslağı yaz.\"",
      "- \"Sayı 01'in planını çıkar: kapak dosyası, deneme, söyleşi, kısa notlar.\"",
      "- \"Kapak dosyası için 800 kelimelik bir açılış denemesi yaz.\"",
    ].join("\n"),
  },
];

export function focusPack(id: string | null | undefined): FocusPack | null {
  return FOCUS_PACKS.find((p) => p.id === id) ?? null;
}

function workspaceId(): string | null {
  const s = bootstrap();
  return s.ok ? s.result.workspaceId : null;
}

/** Kayıtlı odak; null = karşılama henüz görülmedi */
export function getFocus(): FocusValue | null {
  const ws = workspaceId();
  if (!ws) return null;
  try {
    const row = getDb().select({ focus: schema.workspaces.focus }).from(schema.workspaces).where(eq(schema.workspaces.id, ws)).get();
    const v = row?.focus ?? null;
    return v === "serbest" || focusPack(v) ? (v as FocusValue) : null;
  } catch {
    return null;
  }
}

/** Bir ajan için öne çıkan skill'ler: yalnızca paketin odalarındaki (ve konseydeki) ajanlara */
export function focusSkillsFor(department: string): string[] {
  const p = focusPack(getFocus());
  if (!p) return [];
  return p.rooms.includes(department) || department === "council" ? p.skills : [];
}

export function applyFocus(value: FocusValue) {
  const ws = workspaceId();
  if (!ws) throw new Error("Atölye hazır değil.");
  const db = getDb();
  db.update(schema.workspaces).set({ focus: value }).where(eq(schema.workspaces.id, ws)).run();
  emit({ type: "focus_changed", focus: value });
  const pack = focusPack(value);
  if (!pack) return { focus: value, project: null };

  // Örnek proje: aynı başlıkla zaten varsa onu kullan (tekrar seçimde çoğalmasın)
  let project = db.select().from(schema.projects).where(eq(schema.projects.title, pack.sample.title)).get();
  const fresh = !project;
  if (!project) project = db.insert(schema.projects).values({ ...pack.sample, mode: pack.mode, workspaceId: ws }).returning().get();
  else if (project.mode !== pack.mode) project = db.update(schema.projects).set({ mode: pack.mode }).where(eq(schema.projects.id, project.id)).returning().get();
  emit({ type: "projects_changed" });

  // Masalar arasında gidip gelirken karşılama tekrar tekrar yazılmasın
  if (!fresh) return { focus: value, project };
  const m = db
    .insert(schema.messages)
    .values({ projectId: project.id, senderType: "agent", senderId: "director", content: pack.welcome })
    .returning()
    .get();
  emit({ type: "message", projectId: m.projectId, message: m });
  return { focus: value, project };
}

/**
 * Sıradaki adım önerileri: bir ajan işini bitirdiğinde, işi doğal olarak devralacak ekibe tek tıkla geçiş.
 * Örn. araştırma bitti → belgesel tretmanı, ses ekibi, yayın uyarlaması.
 * Öneriler sohbetteki son ajan mesajının altında küçük düğmeler olarak çıkar; tıklayınca hazır mesaj gönderilir.
 */
import type { Agent, Message } from "@/components/studio/types";

export interface NextStep {
  label: string;
  /** Mesajı alacak ajan (yoksa Baş Yönetmen) */
  agentId?: string;
  prompt: string;
}

const STEPS: Record<string, NextStep[]> = {
  // Araştırma ve deneme → belgesel, ses, yayın
  researcher: [
    { label: "Belgesele çevir", agentId: "head_writer", prompt: "Bu araştırmayı temel alarak 5-8 dakikalık bir belgesel tretmanı yaz: açılış, bölümler, anlatıcı sesi ve görüntü önerileri." },
    { label: "Ses ekibine geç", agentId: "sound_designer", prompt: "Bu araştırmadan çıkacak belgesel için ses tasarımı önerisi hazırla: atmosfer sesleri, röportaj kayıt notları, anlatıcı ve müzik ruhu." },
    { label: "Yayına uyarla", agentId: "distribution_strategist", prompt: "Bu araştırmayı haber, e-posta bülteni ve podcast bölümüne uyarlama planı çıkar." },
  ],
  essay_editor: [
    { label: "Mizanpaja geç", agentId: "layout_designer", prompt: "Bu metin için sayfa mizanpajı öner: başlık hiyerarşisi, görsel yerleşimi, alıntı kutuları." },
    { label: "Eleştirel okuma", agentId: "philosopher_critic", prompt: "Bu metni eleştirel bir gözle oku: zayıf argümanlar, eksik bakış açıları, güçlendirme önerileri." },
    { label: "Podcast'e uyarla", agentId: "distribution_strategist", prompt: "Bu metni 10 dakikalık bir podcast bölümüne uyarla: soğuk açılış, üç bölüm, kapanış." },
  ],
  // Senaryo → çekim, storyboard, döküm
  head_writer: [
    { label: "Çekim listesine geç", agentId: "dop", prompt: "Bu senaryo için sahne sahne çekim listesi çıkar: plan ölçeği, kamera hareketi, lens, süre." },
    { label: "Storyboard", agentId: "storyboard_animator", prompt: "Bu senaryonun ana sahneleri için storyboard kare tarifleri hazırla." },
    { label: "Yapım dökümü", agentId: "first_ad", prompt: "Bu senaryonun sahne dökümünü çıkar: oyuncular, mekanlar, aksesuar, özel ihtiyaçlar." },
  ],
  dialogue_doctor: [
    { label: "Senaryoya işle", agentId: "head_writer", prompt: "Bu diyalog düzeltmelerini senaryonun son haline işle ve tam metni ver." },
    { label: "Çekim listesine geç", agentId: "dop", prompt: "Bu sahnelerin çekim listesini çıkar." },
  ],
  short_form_writer: [
    { label: "Çekim planı ve üretim", prompt: "Bu kısa metni çekim planına dök ve üretime hazırla." },
    { label: "Müzik ve ses", agentId: "composer", prompt: "Bu kısa içerik için müzik ve ses önerisi hazırla: tempo, enstrüman, duygu." },
  ],
  // Görsel → ses, kurgu, üretim
  dop: [
    { label: "Işık planı", agentId: "gaffer_lighting", prompt: "Bu çekim listesi için sahne sahne ışık planı hazırla." },
    { label: "Müzik ve ses", agentId: "composer", prompt: "Bu sahneler için müzik ve ses atmosferi öner." },
    { label: "Üretime geç", prompt: "Bu çekim listesini çekim planına dök ve görselleri üretmeye hazırla." },
  ],
  storyboard_animator: [
    { label: "Görselleri üret", prompt: "Bu storyboard'u çekim planına dök ve kareleri üretmeye hazırla." },
    { label: "Kurgu ritmi", agentId: "editor", prompt: "Bu storyboard için kurgu ritmi ve geçiş önerisi hazırla." },
  ],
  art_director: [
    { label: "Karakter tasarımı", agentId: "character_designer", prompt: "Bu görsel dile uygun karakter tasarım tarifleri hazırla." },
    { label: "Işık ve atmosfer", agentId: "gaffer_lighting", prompt: "Bu görsel dil için ışık ve renk atmosferi öner." },
  ],
  // Ses ve post → kurgu, renk, dağıtım
  composer: [
    { label: "Ses tasarımı", agentId: "sound_designer", prompt: "Bu müzik fikriyle uyumlu ses tasarımı ve atmosfer katmanlarını öner." },
    { label: "Kurguya geç", agentId: "editor", prompt: "Müzik ve ses önerilerini kurgu planına işle: sahne geçişleri ve ritim." },
  ],
  sound_designer: [
    { label: "Müzik", agentId: "composer", prompt: "Bu ses tasarımına eşlik edecek müzik önerisi hazırla." },
    { label: "Kurguya geç", agentId: "editor", prompt: "Ses tasarımını kurgu planına işle." },
  ],
  editor: [
    { label: "Renk", agentId: "colorist", prompt: "Bu kurgu için renk düzeltme ve görünüm önerisi hazırla." },
    { label: "Dağıtıma geç", agentId: "distribution_strategist", prompt: "Bu iş için yayın ve dağıtım planı çıkar: platformlar, formatlar, takvim." },
  ],
  colorist: [{ label: "Dağıtıma geç", agentId: "distribution_strategist", prompt: "Bu iş için yayın ve dağıtım planı çıkar." }],
  // Dergi
  magazine_editor_in_chief: [
    { label: "Araştırmaya geç", agentId: "researcher", prompt: "Bu sayı planındaki konular için kaynak ve kronoloji araştırması yap." },
    { label: "Mizanpaj", agentId: "layout_designer", prompt: "Bu sayı için mizanpaj ve kapak önerisi hazırla." },
    { label: "Dağıtım", agentId: "distribution_strategist", prompt: "Bu sayının bülten, sosyal medya ve podcast dağıtım planını çıkar." },
  ],
  layout_designer: [{ label: "Dağıtıma geç", agentId: "distribution_strategist", prompt: "Bu sayının yayın ve dağıtım planını çıkar." }],
  distribution_strategist: [{ label: "Kısa video", agentId: "short_form_writer", prompt: "Bu içerik için 30 saniyelik bir sosyal medya videosu metni yaz." }],
  // Yapım
  documentary_producer: [
    { label: "Araştırmaya geç", agentId: "researcher", prompt: "Bu belgesel sorusu için iddia tablosu çıkar: her iddiaya en az iki bağımsız kaynak, kaynak türü ve teyit durumu." },
    { label: "İtiraz et", agentId: "philosopher_critic", prompt: "Bu belgeselin sorusuna ve bakış açısına itiraz et: neyi görmüyor, kimin sesi eksik?" },
  ],
  first_ad: [
    { label: "Bütçe kontrolü", agentId: "producer_gatekeeper", prompt: "Bu dökümden bütçe tablosu çıkar ve riskli kalemleri işaretle." },
    { label: "Fon sunumu", agentId: "producer_gatekeeper", prompt: "Bu proje için festival/fon pitch deck taslağı hazırla." },
  ],
  producer_gatekeeper: [{ label: "Takvime dök", agentId: "first_ad", prompt: "Bu kararları çekim takvimine ve sahne dökümüne işle." }],
};

/** Ajanın departmanına göre yedek öneriler */
const BY_DEPT: Record<string, string> = {
  writers: "head_writer",
  visuals: "dop",
  audio_post: "editor",
  magazine: "magazine_editor_in_chief",
  production: "first_ad",
};

export function nextStepsFor(m: Message, byId: Map<string, Agent>): NextStep[] {
  const att = m.attachmentsJson ?? {};
  if (m.senderType !== "agent" || !m.senderId || att.streaming) return [];
  if (att.kind && att.kind !== "report") return [];
  // Karşılama mesajındaki tırnaklı öneriler doğrudan tıklanabilir olur
  if (m.content.startsWith("**Hoş geldin, masan hazır.**")) {
    return [...m.content.matchAll(/^- "(.+)"$/gm)].map((x) => ({ label: x[1].length > 46 ? x[1].slice(0, 44) + "…" : x[1], prompt: x[1] }));
  }

  if (!m.content || m.content.trim().length < 120) return [];
  const sender = byId.get(m.senderId);
  const list = STEPS[m.senderId] ?? (sender ? STEPS[BY_DEPT[sender.department] ?? ""] : undefined) ?? [];
  // Kendine yönlenen ya da atölyede olmayan ajana giden önerileri ele
  return list.filter((s) => s.agentId !== m.senderId && (!s.agentId || byId.has(s.agentId)));
}

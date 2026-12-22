/**
 * Belgesel Masası: ortak tipler (sunucu ve arayüz birlikte kullanır; burada sunucu kodu yoktur).
 */
export const STEPS = ["soru", "arastirma", "itiraz", "tretman", "malzeme", "ek_sahne", "kurgu", "final", "dagitim"] as const;
export type StepId = (typeof STEPS)[number];
/** Adımların yanında, kurgu ve final içinde çalışan iki yardımcı iş */
export type TaskKey = StepId | "denetim" | "renk";

export type SourceKind = "birincil" | "ikincil" | "ucuncul";

export interface Source {
  id: string;
  title: string;
  /** Yayıncı ya da kurum: aynı yayıncının iki sayfası tek kaynak sayılır */
  publisher: string;
  /** Bağlantı ya da arşiv künyesi (kutu, sayfa, kayıt no) */
  ref: string;
  kind: SourceKind;
  /** Kurucu kaynağı kendi gözüyle açıp iddiayla karşılaştırdı. Bunu hiçbir ajan işaretleyemez. */
  seen: boolean;
}

export interface Claim {
  id: string;
  no: number;
  text: string;
  sources: Source[];
  note: string;
  /** "atif": filmde kesin bilgi gibi değil, "iddia ediliyor" diye geçer · "cikar": filme girmez */
  resolution: "atif" | "cikar" | null;
}

export type ClaimStatus = "acik" | "dogrulandi" | "atif" | "cikarildi";

export type MaterialKind = "roportaj" | "arsiv" | "cekim";
export type License = "bekliyor" | "kendi" | "kamu_mali" | "lisansli" | "izinli";

export interface Cue {
  start: number;
  end: number;
  text: string;
}

export interface Material {
  id: string;
  no: number;
  kind: MaterialKind;
  title: string;
  /** data/belgesel/<proje>/ içindeki dosya adı */
  file: string;
  media: "video" | "audio" | "image";
  durationSec: number | null;
  /** Konuşan ya da görünen kişi */
  person: string;
  /** Röportaj rızası: kayıtlı rıza ve nerede durduğu */
  consent: boolean;
  consentRef: string;
  license: License;
  licenseRef: string;
  aiGenerated: boolean;
  excluded: boolean;
  transcript: Cue[];
  transcriptState: "yok" | "calisiyor" | "hazir" | "hata";
  transcriptError?: string;
}

export interface Segment {
  id: string;
  kind: "malzeme" | "gorsel" | "kart";
  /** Malzeme ya da görsel kimliği (kartta boş) */
  ref: string;
  in: number;
  durSec: number;
  narration: string;
  caption: string;
  claims: string[];
  /** Olgu iddiası taşımıyor: yorum, duygu ya da yalnızca atmosfer */
  opinion: boolean;
}

export interface FactResult {
  ok: boolean;
  note: string;
  by: "ajan" | "kurucu";
  /** Denetlendiği andaki bölümün parmak izi; bölüm değişince sonuç geçersizdir */
  hash: string;
}

export interface QcItem {
  code: "sure" | "ses_yok" | "ses_yuksekligi" | "ses_tepe" | "siyah" | "sessizlik" | "altyazi" | "karakter" | "anlatim";
  level: "tamam" | "uyari" | "hata";
  value: string;
}

export interface ColorRecipe {
  contrast: number;
  saturation: number;
  brightness: number;
  warmth: number;
}

export interface DeskState {
  topic: string;
  /** İş → başlatılan görevler */
  tasks: Partial<Record<TaskKey, string[]>>;
  card: { no: number; kart: string } | null;
  claims: Claim[];
  materials: Material[];
  noMaterial: boolean;
  /** Kurucu kapıyı kapattı (sorun kalmadıysa geçerlidir) */
  gates: { kaynak: string | null; haklar: string | null };
  skipExtra: boolean;
  segments: Segment[];
  facts: {
    results: Record<string, FactResult>;
    /** Son denetimde ajana verilen bölümler (sıra numarasıyla) */
    asked: { id: string; hash: string }[];
    approvedHash: string | null;
  };
  color: ColorRecipe | null;
  musicId: string | null;
  film: { mediaId: string; hash: string; qc: QcItem[]; at: string } | null;
  finalApproval: { hash: string; approvalId: string; status: "bekliyor" | "onaylandi" | "reddedildi"; note: string } | null;
  render: { state: "calisiyor" | "hata"; error?: string } | null;
  /** Ajan çıktısından en son hangi metnin işlendiği (aynı metin iki kez işlenmesin) */
  parsed: Record<string, string>;
  parseError: Partial<Record<string, boolean>>;
}

/** Arayüzün çevirdiği sorun: kod + hangi satır */
export interface Problem {
  code:
    | "iddia_yok"
    | "iddia_acik"
    | "malzeme_yok"
    | "riza_eksik"
    | "lisans_eksik"
    | "kurgu_bos"
    | "bolum_iddiasiz"
    | "bolum_acik_iddia"
    | "bolum_atifsiz"
    | "bolum_malzeme"
    | "bolum_denetim"
    | "teknik";
  /** İddia, malzeme ya da bölüm numarası */
  no?: number;
  id?: string;
}

export type StepStatus = "kilitli" | "hazir" | "calisiyor" | "onayda" | "senin_sirand" | "hata" | "tamam";

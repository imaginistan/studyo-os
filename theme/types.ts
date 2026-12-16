/**
 * Tema sözleşmesi. Yeni bir tema eklemek için bu tipi dolduran bir dosya yaz
 * (ör. theme/gece-kurgu.ts) ve theme/index.ts içindeki `themes` listesine ekle.
 *
 * - ui: arayüz renkleri → CSS değişkenlerine (--ui-*) dönüşür, Tailwind sınıflarında kullanılır.
 * - fonts: başlık ve metin yazı tipleri (yerel @fontsource paketleri — internetsiz çalışır).
 * - scene: 3D atölyenin ışık ve materyal paleti (React Three Fiber okur).
 * - status: ajan canlı durum renkleri (hem 2D hem 3D).
 */
export type AgentStatus = "idle" | "thinking" | "working" | "waiting_approval" | "done";

export interface StudioTheme {
  id: string;
  name: string;
  ui: {
    /** Uygulama zemini (atölye duvarı/gölgesi) */
    bg: string;
    /** Panel zemini (ceviz) */
    panel: string;
    /** Panelin bir ton açığı (hover, seçili) */
    panelRaised: string;
    /** Kâğıt/keten yüzey (mesaj balonu, kart) */
    paper: string;
    paperInk: string;
    /** Ana metin ve ikincil metin (koyu zeminde) */
    ink: string;
    inkMuted: string;
    /** İnce çizgiler */
    line: string;
    /** Vurgu: kil/kiremit */
    accent: string;
    accentInk: string;
    /** İkincil vurgu: adaçayı */
    sage: string;
    /** Uyarı/onay bekleyen: hardal */
    ochre: string;
    danger: string;
  };
  fonts: {
    serif: string;
    sans: string;
    mono: string;
  };
  radius: { sm: string; md: string; lg: string };
  status: Record<AgentStatus, string>;
  /**
   * Konsey balkonunun arkasındaki duvar yazısı (3D'de kabartma tabela, 2D'de editoryal başlık).
   * Metin büyük harfle ve Türkçe karakterlerle yazılabilir; yazı tipi latin-ext destekli olmalı.
   */
  mural: {
    text: string;
    /** Yazı tipi ailesi (CSS font-family; 3D doku da bunu kullanır) */
    font: string;
    weight: number;
    /** Harf aralığı (yazı boyunun oranı) */
    tracking: number;
    /** Tabela zemini: koyu ceviz */
    plate: string;
    plateDark: string;
    /** Harf: pirinç (açık → orta → koyu) */
    brassLight: string;
    brass: string;
    brassDark: string;
    /** Tabelaya vuran galeri spotu */
    spot: { color: string; intensity: number };
  };
  /** Departman başına imza renk (ajan figürü, oda etiketi) */
  departments: Record<string, string>;
  scene: {
    background: string;
    fog: { color: string; near: number; far: number };
    ambient: { color: string; intensity: number };
    hemisphere: { sky: string; ground: string; intensity: number };
    /** Pencereden giren gün ışığı */
    sun: { color: string; intensity: number; position: [number, number, number] };
    /** Masa lambaları */
    lamp: { color: string; intensity: number; distance: number };
    materials: {
      floor: string;
      floorAlt: string;
      wall: string;
      wallTrim: string;
      mezzanine: string;
      desk: string;
      deskTop: string;
      chair: string;
      rug: string;
      paper: string;
      window: string;
      windowFrame: string;
      plant: string;
      skin: string;
      /** Loft: tuğla, derz, çelik, beton, yaprak (verilmezse sıcak varsayılanlar) */
      brick?: string;
      mortar?: string;
      steel?: string;
      concrete?: string;
      foliage?: string;
    };
  };
}

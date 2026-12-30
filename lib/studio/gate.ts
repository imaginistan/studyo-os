/** Kapının (scripts/kapi.mjs) uygulama tarafı: sunucu betiği aynı süreçte nesneyi buraya bırakır. */
export interface GateState {
  vekil: boolean;
  acik: boolean;
  kod: string | null;
  kodBitis: number | null;
  cihazlar: { id: string; ad: string; eklendi: string }[];
}
interface Gate {
  ozetle(): GateState;
  ac(acik: boolean): Promise<void>;
  yeniKod(): unknown;
  cihazSil(id: string): void;
  yerelMi(damga: string | null): boolean;
}

export function gate(): Gate | undefined {
  return (globalThis as unknown as Record<symbol, Gate | undefined>)[Symbol.for("studyo.kapi")];
}

/** İstek bu bilgisayardan mı? Karar bağlantıya göre verilir; istemcinin yazdığı başlıklara güvenilmez. */
export function isLocalRequest(req: Request): boolean {
  return gate()?.yerelMi(req.headers.get("x-studyo-kapi")) ?? false;
}

/** Kapısız başlatılan sunucu herkese açık kalırdı; o yüzden hiç açılmaz. */
export function requireGate(): void {
  if (gate()) return;
  console.error("[Stüdyo OS] Güvenlik için stüdyo yalnızca ./baslat.sh, baslat.bat ya da `npm run dev` / `npm start` ile açılır.");
  process.exit(1);
}

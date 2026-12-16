/** Yaratıcı Kısıt Kartları: deste ve rastgele kart çekme (?cek=1). */
import { handle } from "@/lib/studio/http";
import { constraintDeck, drawConstraints } from "@/lib/studio/evolution";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  return handle(() => (u.searchParams.get("cek") ? { kart: drawConstraints(u.searchParams.get("tur") ?? "film", 1)[0] ?? null } : { kartlar: constraintDeck() }));
}

import { handle } from "@/lib/studio/http";
import { heroProvider } from "@/lib/media/hero";

export const dynamic = "force-dynamic";

/** Sohbet düğmeleri için: hangi onaylı Hero sağlayıcısı bağlı, tahmini ücret ne. Anahtar dönmez. */
export function GET() {
  return handle(async () => {
    const h = await heroProvider();
    return { id: h.id, via: h.via, name: h.name, imageModel: h.imageModel, clipModel: h.clipModel, imageCost: h.imageCost, clipCost: h.clipCost };
  });
}

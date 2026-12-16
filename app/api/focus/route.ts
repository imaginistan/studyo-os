import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { applyFocus, FOCUS_PACKS, getFocus } from "@/lib/studio/focus";

export const dynamic = "force-dynamic";

/** Atölye Odağı: kayıtlı seçim ve hazır paketler */
export async function GET() {
  return handle(async () => ({ focus: getFocus(), packs: FOCUS_PACKS.map(({ welcome, ...p }) => p) }));
}

const Pick = z.object({ focus: z.enum(["director", "journalist", "producer", "publisher", "serbest"]) });

export async function POST(req: Request) {
  return handle(async () => applyFocus(Pick.parse(await body(req)).focus));
}

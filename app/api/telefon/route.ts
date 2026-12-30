/** Telefon ve ortak yazar erişimi: aç/kapat, eşleştirme kodu, cihaz silme. Yalnızca bu bilgisayardan. */
import { z } from "zod";
import { gate, isLocalRequest } from "@/lib/studio/gate";
import { body, handle } from "@/lib/studio/http";
import { UserError } from "@/lib/studio/service";
import { lanUrls } from "@/lib/writers-room/device";

export const dynamic = "force-dynamic";

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), open: z.boolean() }),
  z.object({ action: z.literal("code") }),
  z.object({ action: z.literal("remove"), id: z.string() }),
]);

function local(req: Request) {
  const g = gate();
  if (!g || !isLocalRequest(req)) throw new UserError("Cihaz erişimi yalnızca stüdyonun çalıştığı bilgisayardan yönetilebilir.", 403);
  return g;
}
const state = (g: ReturnType<typeof local>) => ({ ...g.ozetle(), urls: lanUrls() });

export function GET(req: Request) {
  return handle(() => state(local(req)));
}

export function POST(req: Request) {
  return handle(async () => {
    const g = local(req);
    const a = Action.parse(await body(req));
    if (a.action === "open") await g.ac(a.open);
    else if (a.action === "remove") g.cihazSil(a.id);
    else if (!g.ozetle().acik) throw new UserError("Önce ağ erişimini aç.");
    else g.yeniKod();
    return state(g);
  });
}

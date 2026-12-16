/** Kurucu bir mutasyonu seçer: ana taslak olur ve Evrim Hafızası'na işlenir. */
import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { chooseMutation } from "@/lib/studio/mutations";

const Input = z.object({ messageId: z.string().min(1), key: z.enum(["minimal", "surreal", "ciplak"]) });

export async function POST(req: Request) {
  return handle(async () => {
    const { messageId, key } = Input.parse(await body(req));
    return chooseMutation(messageId, key);
  });
}

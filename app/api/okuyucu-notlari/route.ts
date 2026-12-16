/** Okuma Odası'ndan dönen okuyucu notlarını (.json) içeri alır. */
import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { importReaderNotes } from "@/lib/studio/reader-notes";

export const maxDuration = 120;

const Input = z.object({ data: z.unknown(), projectId: z.string().nullable().optional(), learn: z.boolean().default(false) });

export async function POST(req: Request) {
  return handle(async () => importReaderNotes(Input.parse(await body(req))));
}

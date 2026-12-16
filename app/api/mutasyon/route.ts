/** Hayal Gücünü Zorla: bir sohbet mesajını ya da mühürlü işi 3 radikal mutasyona kırar. */
import { z } from "zod";
import { body, handle } from "@/lib/studio/http";
import { mutate } from "@/lib/studio/mutations";

export const maxDuration = 300;

const Input = z
  .object({ projectId: z.string().optional(), messageId: z.string().optional(), taskId: z.string().optional() })
  .refine((v) => v.messageId || v.taskId, { message: "Mutasyon için bir mesaj ya da eser seç." });

export async function POST(req: Request) {
  return handle(async () => ({ message: await mutate(Input.parse(await body(req))) }));
}

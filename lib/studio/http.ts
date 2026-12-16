import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { UserError } from "./service";

/** API rotaları için ortak hata işleyici: kullanıcı dostu Türkçe mesaj döndürür. */
export async function handle<T>(fn: () => T | Promise<T>, okStatus = 200) {
  try {
    return NextResponse.json(await fn(), { status: okStatus });
  } catch (e) {
    if (e instanceof ZodError)
      return NextResponse.json({ error: e.issues.map((i) => i.message).join(" · ") }, { status: 400 });
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[Stüdyo OS] Beklenmeyen hata:", e);
    return NextResponse.json({ error: "Beklenmeyen bir hata oluştu. Ayrıntı sunucu kaydında." }, { status: 500 });
  }
}

export async function body(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new UserError("İstek gövdesi okunamadı (geçersiz JSON).");
  }
}

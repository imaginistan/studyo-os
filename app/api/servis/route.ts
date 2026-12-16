import { NextResponse } from "next/server";
import { securityReport, serviceReport } from "@/lib/studio/diagnostics";

export const dynamic = "force-dynamic";

/** Teknik Servis (?tur=servis) ya da Güvenlik (?tur=guvenlik) raporu. Anahtar değerleri asla döndürülmez. */
export async function GET(req: Request) {
  const tur = new URL(req.url).searchParams.get("tur");
  const report = tur === "guvenlik" ? securityReport() : await serviceReport();
  return NextResponse.json(report);
}

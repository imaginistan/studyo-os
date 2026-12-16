import { handle } from "@/lib/studio/http";
import { contributionsOf, projectOf } from "@/lib/writers-room/api";
import { listContributions, toCsv } from "@/lib/writers-room/contributions";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ projectId: string }> };

/** ?format=csv → indirilebilir döküm; ?format=json → ham contributions.json; varsayılan: liste + özet */
export const GET = async (req: Request, { params }: Ctx) => {
  const { projectId } = await params;
  const format = new URL(req.url).searchParams.get("format");
  if (format === "csv" || format === "json") {
    try {
      const p = projectOf(projectId);
      const rows = listContributions(projectId);
      const slug = p.title.toLocaleLowerCase("tr").replace(/[^a-z0-9çğıöşü]+/g, "-").replace(/^-|-$/g, "") || "proje";
      const body = format === "csv" ? toCsv(rows) : JSON.stringify(rows, null, 2);
      return new Response(body, {
        headers: {
          "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`katki-defteri-${slug}.${format}`)}`,
        },
      });
    } catch (e) {
      return handle(() => {
        throw e;
      });
    }
  }
  return handle(() => contributionsOf(projectId));
};

import { addLibraryFile, listLibrary, UserError } from "@/lib/studio/service";
import { handle } from "@/lib/studio/http";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(() => ({ docs: listLibrary(new URL(req.url).searchParams.get("agentId") ?? undefined) }));

/** Çoklu dosya yükleme (multipart): alanlar "files" ve isteğe bağlı "agentId". */
export const POST = (req: Request) =>
  handle(async () => {
    const form = await req.formData().catch(() => {
      throw new UserError("Dosyalar okunamadı.");
    });
    const agentId = (form.get("agentId") as string | null) || null;
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    if (!files.length) throw new UserError("Yüklenecek dosya yok.");
    const saved = [];
    for (const f of files) saved.push(await addLibraryFile(f, agentId));
    return { saved };
  }, 201);

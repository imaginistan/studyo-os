import { NextResponse } from "next/server";
import { works } from "@/lib/studio/orchestrator";
import { engineStatus, listImages } from "@/lib/media/images";
import { listShowcases } from "@/lib/studio/showcase";
import { listMedia } from "@/lib/media/store";
import { hasFfmpeg } from "@/lib/media/ffmpeg";

export const dynamic = "force-dynamic";

/** Eserler: mühürlenmiş metinler + görseller + ses/müzik/video + motor durumu. */
export async function GET(req: Request) {
  const projectId = new URL(req.url).searchParams.get("projectId");
  return NextResponse.json({
    works: works(projectId),
    images: listImages(projectId),
    media: listMedia(projectId),
    ffmpeg: await hasFfmpeg(),
    engine: await engineStatus(true),
    exports: projectId ? listShowcases(projectId) : [],
  });
}

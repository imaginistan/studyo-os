import { createProject, listProjects } from "@/lib/studio/service";
import { body, handle } from "@/lib/studio/http";

export const dynamic = "force-dynamic";
export const GET = () => handle(() => ({ projects: listProjects() }));
export const POST = async (req: Request) => handle(async () => ({ project: createProject((await body(req)) as never) }), 201);

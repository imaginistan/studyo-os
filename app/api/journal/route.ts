import { journal } from "@/lib/studio/orchestrator";
import { handle } from "@/lib/studio/http";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(() => journal());
}

import { listApprovals } from "@/lib/studio/service";
import { handle } from "@/lib/studio/http";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(() => {
    const s = new URL(req.url).searchParams.get("status");
    const status = s === "pending" || s === "approved" || s === "revision_requested" || s === "rejected" ? s : undefined;
    return { approvals: listApprovals(status) };
  });

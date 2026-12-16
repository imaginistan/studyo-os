import type { StudioTheme, AgentStatus } from "@/theme/types";
import { useTranslations } from "next-intl";
import { STATUS_LABEL } from "./types";

export default function StatusLegend({ theme, className = "" }: { theme: StudioTheme; className?: string }) {
  const t = useTranslations("status");
  return (
    <ul className={`flex flex-wrap gap-x-3 gap-y-1 rounded-md bg-panel/80 px-3 py-2 text-[11px] text-ink-muted backdrop-blur-sm ${className}`}>
      {(Object.keys(STATUS_LABEL) as AgentStatus[]).map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: theme.status[s] }} />
          {t(s)}
        </li>
      ))}
    </ul>
  );
}

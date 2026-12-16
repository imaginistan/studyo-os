"use client";

/** Masadaki uğraş baloncuğu, arayüz diline göre (bkz. types.ts → activityLabel). */
import { useTranslations } from "next-intl";
import { ACTIVITY, type AgentStatus } from "./types";

export function useActivityLabel() {
  const t = useTranslations("activity");
  return (department: string, status: AgentStatus): string => {
    if (status === "working") return department in ACTIVITY ? t(`room.${department}`) : t("working");
    if (status === "thinking") return t("thinking");
    if (status === "waiting_approval") return t("waiting");
    if (status === "done") return t("done");
    return t("idle");
  };
}

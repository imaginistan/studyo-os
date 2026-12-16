"use client";

import { useEffect, useState } from "react";

/** Telefon genişliği: yazı odası dokunmatik düzene geçer (tek sütun, sekmeli sahne masası). */
export function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

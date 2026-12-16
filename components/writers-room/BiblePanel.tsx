"use client";

/** Dizi İncili: @continuity_supervisor'ın kıyas belgesi. Markdown; her yazar düzenleyebilir. */
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { Overview } from "./types";
import type { Post } from "./WritersRoom";

export default function BiblePanel({ data, me, post, onSaved }: { data: Overview; me: string; post: Post; onSaved: () => void }) {
  const t = useTranslations("writersRoom");
  const [text, setText] = useState(data.bible);
  const [saved, setSaved] = useState(data.bible);
  const [msg, setMsg] = useState<string | null>(null);
  const [auto, setAuto] = useState(data.config.autoContinuity);

  useEffect(() => {
    // Öbür yazar kaydettiyse ve burada yazılmamış değişiklik yoksa güncelle
    if (text === saved) setText(data.bible);
    setSaved(data.bible);
    setAuto(data.config.autoContinuity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.bible, data.config.autoContinuity]);

  const save = async () => {
    if (!me) return setMsg(t("pickWriter"));
    try {
      await post({ action: "bible", text });
      setSaved(text);
      setMsg(t("bibleSaved"));
      onSaved();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 text-sm">
        <p className="text-xs text-ink-muted">{data.bibleIsTemplate && text === data.bible ? t("bibleTemplateHint") : t("bibleHint")}</p>
        <label className="ml-auto flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={auto}
            onChange={async (e) => {
              setAuto(e.target.checked);
              await post({ action: "config", autoContinuity: e.target.checked }).catch(() => {});
            }}
          />
          {t("autoContinuity")}
        </label>
        {msg && <span className="text-xs text-ink-muted">{msg}</span>}
        <button onClick={save} disabled={text === saved && !data.bibleIsTemplate} className="rounded-md bg-accent px-3 py-1 text-accent-ink disabled:opacity-40">
          {t("save")}
        </button>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        className="min-h-0 flex-1 resize-none bg-paper px-6 py-5 font-mono text-sm leading-relaxed text-paper-ink outline-none sm:px-12"
      />
    </div>
  );
}

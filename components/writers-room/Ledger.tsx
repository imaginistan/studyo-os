"use client";

/**
 * Katkı Defteri: kim, hangi sahneye, ne kadar katkı verdi. Yazar toplamları, bölüm bazlı paylar,
 * süzülebilir zaman akışı ve CSV / JSON döküm.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { api } from "@/components/studio/types";
import { when } from "./SceneList";
import { useRoomEvents } from "./WritersRoom";
import { ownerTone, type AuthorTotals, type Contribution, type Writer } from "./types";

export default function Ledger({ projectId, writers }: { projectId: string; writers: Writer[] }) {
  const t = useTranslations("writersRoom");
  const locale = useLocale();
  const [rows, setRows] = useState<Contribution[]>([]);
  const [authors, setAuthors] = useState<AuthorTotals[]>([]);
  const [episodes, setEpisodes] = useState<{ episode: number; lines: Record<string, number> }[]>([]);
  const [fAuthor, setFAuthor] = useState("");
  const [fEpisode, setFEpisode] = useState("");
  const [fAction, setFAction] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ contributions: Contribution[]; summary: { authors: AuthorTotals[]; episodes: { episode: number; lines: Record<string, number> }[] } }>(
      `/api/yazi-odasi/${projectId}/katki`,
    )
      .then((d) => {
        setRows(d.contributions);
        setAuthors(d.summary.authors);
        setEpisodes(d.summary.episodes);
      })
      .catch((e) => setError(e.message));
  }, [projectId]);
  useEffect(load, [load]);
  useRoomEvents(
    projectId,
    useCallback(
      (e: { what: string }) => {
        if (e.what === "contrib") load();
      },
      [load],
    ),
  );

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) => (!fAuthor || r.author === fAuthor) && (!fEpisode || String(r.episode) === fEpisode) && (!fAction || r.action_type === fAction),
      ),
    [rows, fAuthor, fEpisode, fAction],
  );
  const tone = (a: string) => ownerTone(a, writers);
  const totalLines = authors.reduce((n, a) => n + a.lines_added + a.lines_modified, 0) || 1;
  const actions = [...new Set(rows.map((r) => r.action_type))];

  return (
    <div className="h-full overflow-y-auto p-4">
      {error && <p className="mb-3 text-sm text-danger">{error}</p>}
      <div className="mb-4 flex flex-wrap items-baseline gap-3">
        <p className="max-w-2xl text-sm text-ink-muted">{t("ledgerIntro")}</p>
        <span className="ml-auto flex gap-2 text-sm">
          <a href={`/api/yazi-odasi/${projectId}/katki?format=csv`} className="rounded-md border border-line px-3 py-1 hover:bg-panel-raised">
            {t("downloadCsv")}
          </a>
          <a href={`/api/yazi-odasi/${projectId}/katki?format=json`} className="rounded-md border border-line px-3 py-1 hover:bg-panel-raised">
            contributions.json
          </a>
        </span>
      </div>

      {authors.length === 0 && <p className="font-serif italic text-ink-muted">{t("ledgerEmpty")}</p>}

      {authors.length > 0 && (
        <>
          {/* Toplam pay şeridi */}
          <div className="mb-1 flex h-3 overflow-hidden rounded-full bg-panel-raised" aria-label={t("shareAria")}>
            {authors.map((a) => (
              <span key={a.author} className={tone(a.author).bar} style={{ width: `${((a.lines_added + a.lines_modified) / totalLines) * 100}%` }} />
            ))}
          </div>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {authors.map((a) => {
              const lines = a.lines_added + a.lines_modified;
              return (
                <section key={a.author} className="rounded-lg border border-line bg-panel/85 p-3">
                  <p className={`font-serif text-lg ${tone(a.author).chip.split(" ")[1]}`}>{a.author}</p>
                  <p className="text-2xl tabular-nums">
                    {Math.round((lines / totalLines) * 100)}
                    <span className="text-sm text-ink-muted">%</span>
                  </p>
                  <p className="text-xs text-ink-muted">
                    {t("authorStats", { added: a.lines_added, modified: a.lines_modified, scenes: a.scenes, actions: a.actions })}
                  </p>
                  <p className="mt-1.5 flex flex-wrap gap-1">
                    {Object.entries(a.byAction).map(([k, v]) => (
                      <span key={k} className="rounded bg-panel-raised px-1.5 text-[10px] text-ink-muted">
                        {t(`action.${k}`)} {v}
                      </span>
                    ))}
                  </p>
                </section>
              );
            })}
          </div>

          {episodes.length > 0 && (
            <section className="mb-5 rounded-lg border border-line bg-panel/85 p-3">
              <p className="mb-2 text-[11px] uppercase tracking-[0.16em] text-ink-muted">{t("byEpisode")}</p>
              <ul className="space-y-1.5">
                {episodes.map((e) => {
                  const sum = Object.values(e.lines).reduce((n, x) => n + x, 0);
                  return (
                    <li key={e.episode} className="flex items-center gap-3 text-xs">
                      <span className="w-16 shrink-0 text-ink-muted">{t("episodeN", { n: e.episode })}</span>
                      <span className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-panel-raised">
                        {sum > 0 &&
                          Object.entries(e.lines).map(([a, n]) => (
                            <span key={a} title={`${a}: ${n}`} className={tone(a).bar} style={{ width: `${(n / sum) * 100}%` }} />
                          ))}
                      </span>
                      <span className="w-40 shrink-0 truncate text-ink-muted">
                        {Object.entries(e.lines)
                          .filter(([, n]) => n > 0)
                          .map(([a, n]) => `${a} ${Math.round((n / (sum || 1)) * 100)}%`)
                          .join(" · ") || t("noLines")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="rounded-lg border border-line bg-panel/85">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-xs">
              <span className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">{t("timeline")}</span>
              <select value={fAuthor} onChange={(e) => setFAuthor(e.target.value)} className="ml-auto rounded border border-line bg-bg px-2 py-1">
                <option value="">{t("allAuthors")}</option>
                {authors.map((a) => (
                  <option key={a.author}>{a.author}</option>
                ))}
              </select>
              <select value={fEpisode} onChange={(e) => setFEpisode(e.target.value)} className="rounded border border-line bg-bg px-2 py-1">
                <option value="">{t("allEpisodes")}</option>
                {[...new Set(rows.map((r) => r.episode).filter((x) => x != null))].sort((a, b) => a! - b!).map((n) => (
                  <option key={n} value={String(n)}>
                    {t("episodeN", { n: n! })}
                  </option>
                ))}
              </select>
              <select value={fAction} onChange={(e) => setFAction(e.target.value)} className="rounded border border-line bg-bg px-2 py-1">
                <option value="">{t("allActions")}</option>
                {actions.map((a) => (
                  <option key={a} value={a}>
                    {t(`action.${a}`)}
                  </option>
                ))}
              </select>
            </div>
            <ol className="divide-y divide-line">
              {filtered.slice(0, 400).map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-sm">
                  <span className="w-28 shrink-0 text-xs tabular-nums text-ink-muted">{when(r.timestamp, locale)}</span>
                  <span className={`w-36 shrink-0 truncate ${tone(r.author).chip.split(" ")[1]}`}>{r.author}</span>
                  <span className="w-28 shrink-0 text-xs text-ink-muted">{t(`action.${r.action_type}`)}</span>
                  <span className="w-20 shrink-0 text-xs text-ink-muted">
                    {r.episode != null ? (r.scene != null ? `${r.episode}.${r.scene}` : t("episodeShort", { n: r.episode })) : "—"}
                  </span>
                  <span className="min-w-0 flex-1">{r.summary}</span>
                  {(r.lines_added > 0 || r.lines_modified > 0) && (
                    <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                      +{r.lines_added} ~{r.lines_modified}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}

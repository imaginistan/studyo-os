/**
 * Ajan yanıtları için küçük ve güvenli Markdown okuyucu (HTML enjeksiyonu yok; her şey React öğesi).
 * Desteklenen: başlıklar, madde ve numaralı listeler, alıntı, ayraç, **kalın**, *italik*, `kod`.
 */
import { Fragment, type ReactNode } from "react";

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${keyBase}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={k} className="font-semibold text-ink">{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-black/25 px-1 text-[0.9em] text-ochre">{t.slice(1, -1)}</code>);
    else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index! + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  let fence: string[] | null = null;

  const flushPara = () => {
    if (para.length) {
      const k = `p${blocks.length}`;
      blocks.push(
        <p key={k}>
          {para.map((l, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {inline(l, `${k}-${i}`)}
            </Fragment>
          ))}
        </p>,
      );
      para = [];
    }
  };
  const flushList = () => {
    if (list) {
      const k = `l${blocks.length}`;
      const items = list.items.map((it, i) => <li key={i}>{inline(it, `${k}-${i}`)}</li>);
      blocks.push(
        list.ordered ? (
          <ol key={k} className="list-decimal space-y-0.5 pl-5">{items}</ol>
        ) : (
          <ul key={k} className="list-disc space-y-0.5 pl-5 marker:text-ochre">{items}</ul>
        ),
      );
      list = null;
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) {
      if (fence) {
        blocks.push(
          <pre key={`f${blocks.length}`} className="overflow-x-auto rounded-md bg-black/25 px-2.5 py-2 font-mono text-[0.85em] leading-relaxed whitespace-pre-wrap text-ink-muted">
            {fence.join("\n")}
          </pre>,
        );
        fence = null;
      } else {
        flushPara();
        flushList();
        fence = [];
      }
      continue;
    }
    if (fence) {
      fence.push(raw);
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (!line.trim()) {
      flushPara();
      flushList();
    } else if (/^(\*\*\*|---|___)\s*$/.test(line.trim())) {
      flushPara();
      flushList();
      blocks.push(<hr key={`hr${blocks.length}`} className="my-1 border-line" />);
    } else if (h) {
      flushPara();
      flushList();
      const k = `h${blocks.length}`;
      blocks.push(
        <p key={k} className={`font-serif text-ink ${h[1].length <= 2 ? "text-lg" : "text-base"} leading-snug`}>
          {inline(h[2].replace(/\*\*/g, ""), k)}
        </p>,
      );
    } else if (ul || ol) {
      flushPara();
      const ordered = !ul;
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((ul ?? ol)![1]);
    } else if (line.startsWith(">")) {
      flushPara();
      flushList();
      const k = `q${blocks.length}`;
      blocks.push(
        <blockquote key={k} className="border-l-2 border-ochre/60 pl-2.5 italic text-ink-muted">
          {inline(line.replace(/^>\s?/, ""), k)}
        </blockquote>,
      );
    } else {
      flushList();
      para.push(line);
    }
  }
  if (fence) para.push(...fence);
  flushPara();
  flushList();
  return <div className="space-y-2">{blocks}</div>;
}

/** Eşleştirilmemiş cihazın gördüğü tek sayfa: kod girişi. Metinler locales/ içindedir. */
import fs from "node:fs";

export const CEREZ_SECENEK = "Path=/; HttpOnly; SameSite=Lax; Max-Age=15552000";
const metin = Object.fromEntries(["tr", "en"].map((d) => [d, JSON.parse(fs.readFileSync(new URL(`../locales/${d}.json`, import.meta.url), "utf8")).pairing]));
const kac = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function sayfa(req, yanlis = false) {
  const dil = /^\s*en/i.test(String(req.headers["accept-language"] ?? "")) ? "en" : "tr";
  const t = metin[dil];
  return `<!doctype html><html lang="${dil}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stüdyo OS</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#1e1611;color:#efe6d6;font:17px/1.55 Georgia,serif}main{width:min(340px,86vw)}h1{font-size:1.7rem;line-height:1.15;margin:0 0 .5em}p{color:#d9ccb5;margin:0 0 1.2em}input,button{box-sizing:border-box;width:100%;font:inherit;padding:.7em;border-radius:6px;border:1px solid #8d7356}input{background:#14100d;color:inherit;text-align:center;letter-spacing:.2em;font-size:1.3rem;text-transform:uppercase}button{margin-top:.8em;background:#d8432b;border-color:#d8432b;color:#fff8f0}.h{color:#ffb4a3}</style></head>
<body><main><h1>${kac(t.pageTitle)}</h1><p>${kac(t.pageBody)}</p>${yanlis ? `<p class="h" role="alert">${kac(t.pageWrong)}</p>` : ""}
<form method="post" action="/kapi/eslestir"><input name="kod" aria-label="${kac(t.code)}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" required autofocus><button>${kac(t.pageButton)}</button></form></main></body></html>`;
}

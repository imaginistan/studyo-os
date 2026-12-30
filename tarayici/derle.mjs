/**
 * Tarayıcı atölyesini derler: tarayici/app + 3D paket → tarayici/cikti/app
 * Çalıştır: npm run tarayici   (çıktı klasörü sitenin /app klasörüdür)
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { cp, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const burasi = path.dirname(fileURLToPath(import.meta.url));
const cikti = path.join(burasi, "cikti", "app");

await rm(cikti, { recursive: true, force: true });
await cp(path.join(burasi, "app"), cikti, { recursive: true });

const stilEklentisi = {
  name: "sahne3d-stil",
  setup(b) {
    b.onResolve({ filter: /^sahne3d-stil$/ }, () => ({ path: path.join(burasi, "sahne3d.css"), namespace: "stil" }));
    b.onLoad({ filter: /.*/, namespace: "stil" }, async ({ path: from }) => {
      const { css } = await postcss([tailwind({ optimize: true })]).process(await readFile(from, "utf8"), { from });
      return { contents: css, loader: "text" };
    });
  },
};

await esbuild.build({
  entryPoints: [path.join(burasi, "sahne3d.tsx")],
  outfile: path.join(cikti, "sahne3d.js"),
  tsconfig: path.join(burasi, "..", "tsconfig.json"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  minify: true,
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [stilEklentisi],
});
console.log(`sahne3d.js: ${Math.round((await stat(path.join(cikti, "sahne3d.js"))).size / 1024)} KB → ${path.relative(process.cwd(), cikti)}`);

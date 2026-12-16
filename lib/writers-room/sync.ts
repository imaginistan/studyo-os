/**
 * Eşitleme çakışmaları: iki bilgisayar aynı dosyayı eşitleme bitmeden değiştirirse Syncthing, Nextcloud
 * ya da Dropbox bir "çakışma kopyası" bırakır. Bunları bulup arayüzde gösteririz; sahne kopyaları
 * birleştirme ekranında açılır, sonra kopya silinir. Hiçbir şey kendiliğinden silinmez.
 */
import fs from "node:fs";
import path from "node:path";
import { UserError } from "@/lib/studio/service";
import { roomDir } from "./store";

const PATTERN = /\.sync-conflict-|conflicted copy|\(conflict|_conflict-|\.conflict\d*\./i;

export interface SyncConflict {
  /** oda klasörüne göreli yol */
  file: string;
  kind: "scene" | "beat" | "bible" | "other";
  episode?: number;
  scene?: number;
  modifiedAt: string;
}

export function findConflicts(projectId: string): SyncConflict[] {
  const root = roomDir(projectId);
  const out: SyncConflict[] = [];
  const walk = (d: string, depth: number) => {
    let ents: fs.Dirent[] = [];
    try {
      ents = fs.readdirSync(/*turbopackIgnore: true*/ d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      // Syncthing'in kendi klasörleri (.stversions, .stfolder) atlanır
      if (e.name.startsWith(".")) continue;
      const abs = path.join(d, e.name);
      if (e.isDirectory()) {
        if (depth < 2) walk(abs, depth + 1);
        continue;
      }
      if (!PATTERN.test(e.name)) continue;
      const rel = path.relative(root, abs).split(path.sep).join("/");
      // Katkı dosyaları kimlikle birleştirildiği için çakışma kopyaları zararsızdır
      if (rel.startsWith("katki/")) continue;
      const m = /episode_(\d+)_scene_(\d+)/.exec(e.name);
      const kind: SyncConflict["kind"] = m ? "scene" : rel.startsWith("beats/") ? "beat" : /series_bible/.test(e.name) ? "bible" : "other";
      let modifiedAt = "";
      try {
        modifiedAt = fs.statSync(/*turbopackIgnore: true*/ abs).mtime.toISOString();
      } catch {}
      out.push({ file: rel, kind, episode: m ? Number(m[1]) : undefined, scene: m ? Number(m[2]) : undefined, modifiedAt });
    }
  };
  walk(root, 0);
  return out;
}

function resolveConflictPath(projectId: string, file: string): string {
  const root = roomDir(projectId);
  const abs = path.resolve(root, file);
  if (!abs.startsWith(root + path.sep) || !PATTERN.test(path.basename(abs))) throw new UserError("Bu bir çakışma kopyası değil.", 400);
  return abs;
}

export function readConflict(projectId: string, file: string): string {
  try {
    return fs.readFileSync(/*turbopackIgnore: true*/ resolveConflictPath(projectId, file), "utf8");
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError("Çakışma kopyası bulunamadı (öbür bilgisayarda çözülmüş olabilir).", 404);
  }
}

export function dropConflict(projectId: string, file: string): void {
  try {
    fs.unlinkSync(resolveConflictPath(projectId, file));
  } catch (e) {
    if (e instanceof UserError) throw e;
  }
}

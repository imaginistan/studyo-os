/**
 * Bu bilgisayarın kalıcı kimliği. Eşitlenen klasörde (Syncthing, Nextcloud…) her cihaz yalnızca
 * kendi dosyasına yazar; böylece iki yazarın aynı dosyayı aynı anda değiştirmesinden doğan
 * eşitleme çakışmaları baştan önlenir. Kimlik eşitlenmeyen data/cihaz.json'da durur.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DATA_DIR } from "@/lib/paths";

const FILE = path.join(DATA_DIR, "cihaz.json");
let cached: string | null = null;

export function deviceId(): string {
  if (cached) return cached;
  try {
    const d = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ FILE, "utf8")) as { id?: string };
    if (d.id && /^[a-z0-9-]{3,60}$/.test(d.id)) return (cached = d.id);
  } catch {}
  const host = os
    .hostname()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  const id = `${host || "cihaz"}-${crypto.randomBytes(3).toString("hex")}`;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(/*turbopackIgnore: true*/ FILE, JSON.stringify({ id, created_at: new Date().toISOString() }, null, 2) + "\n", "utf8");
  return (cached = id);
}

/** Aynı ağdaki öbür yazarın açacağı adresler (ör. http://192.168.1.5:3333). */
export function lanUrls(): string[] {
  const port = process.env.PORT || "3333";
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const n of list ?? []) if (n.family === "IPv4" && !n.internal) out.push(`http://${n.address}:${port}`);
  return out;
}

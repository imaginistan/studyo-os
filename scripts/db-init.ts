/** Komut satırından veritabanını hazırla ve config/ dosyalarını yükle: `npm run db:init` */
import { seed, tableCounts } from "../lib/config/seed";
import { closeDb } from "../lib/db";
import { paths, toRelative } from "../lib/paths";

try {
  const r = seed();
  console.log(`✓ Veritabanı hazır: ${toRelative(paths.db)}`);
  console.log(`✓ ${r.agentsUpserted} ajan eşitlendi (${r.agentsDeactivated} pasifleştirildi)`);
  console.log(`✓ Manifesto ${r.manifestoUpdated ? "güncellendi" : "zaten güncel"}`);
  console.table(tableCounts());
  closeDb();
} catch (e) {
  console.error(`✗ Başlatma hatası:\n${(e as Error).message}`);
  process.exit(1);
}

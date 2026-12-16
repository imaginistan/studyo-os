/**
 * Veritabanı bağlantısı (tekil). İlk erişimde klasörleri oluşturur ve migration'ları uygular.
 */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";
import { ensureDataDirs, paths } from "../paths";

export type DB = BetterSQLite3Database<typeof schema>;

const globalForDb = globalThis as unknown as { __studyoDb?: DB; __studyoSqlite?: Database.Database; __studyoMigrations?: number };

let lastCheck = 0;

/** Kayıtlı migration sayısı: sunucu açıkken yeni bir migration gelirse (güncelleme) bir sonraki erişimde uygulanır */
function migrationCount(): number {
  try {
    return JSON.parse(fs.readFileSync(path.join(paths.migrations, "meta", "_journal.json"), "utf8")).entries.length;
  } catch {
    return 0;
  }
}

function open(): DB {
  ensureDataDirs();
  let sqlite: Database.Database;
  try {
    sqlite = new Database(paths.db);
  } catch (err) {
    throw new Error(
      "Veritabanı açılamadı. Klasörü başka bir işletim sisteminden taşıdıysan " +
        "`npm rebuild better-sqlite3` komutunu çalıştır (baslat betikleri bunu otomatik dener).\n" +
        String(err),
    );
  }
  // USB belleklerde güvenli ve hızlı: WAL günlüğü, yabancı anahtarlar açık.
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  // Eşzamanlı yazımlarda "database is locked" yerine 10 sn bekle; WAL ile NORMAL senkron güvenli ve hızlı
  sqlite.pragma("busy_timeout = 10000");
  sqlite.pragma("synchronous = NORMAL");

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: paths.migrations });
  globalForDb.__studyoMigrations = migrationCount();
  globalForDb.__studyoSqlite = sqlite;
  return db;
}

export function getDb(): DB {
  if (!globalForDb.__studyoDb) globalForDb.__studyoDb = open();
  else if (Date.now() - lastCheck > 10_000 && ((lastCheck = Date.now()), globalForDb.__studyoMigrations !== migrationCount())) {
    migrate(globalForDb.__studyoDb, { migrationsFolder: paths.migrations });
    globalForDb.__studyoMigrations = migrationCount();
  }
  return globalForDb.__studyoDb;
}

export function closeDb(): void {
  globalForDb.__studyoSqlite?.close();
  globalForDb.__studyoSqlite = undefined;
  globalForDb.__studyoDb = undefined;
}

export { schema };

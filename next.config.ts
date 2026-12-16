import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  // better-sqlite3 yerel (native) bir modüldür; paketlenmeden Node tarafında çalışır.
  serverExternalPackages: ["better-sqlite3", "@gradio/client", "msedge-tts"],
  // Telefondan aynı ağ üzerinden (ör. http://192.168.1.20:3333) bağlanınca canlı yenileme engellenmesin
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.local"],
};

export default withNextIntl(nextConfig);

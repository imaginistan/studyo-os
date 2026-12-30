import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  // better-sqlite3 ve @resvg/resvg-js yerel (native) modüllerdir; paketlenmeden Node tarafında çalışır.
  serverExternalPackages: ["better-sqlite3", "@gradio/client", "msedge-tts", "@resvg/resvg-js"],
  // Telefondan ya da ortak yazarın bilgisayarından bağlanınca (aynı ağ: http://192.168.x.x:3333,
  // Tailscale: http://100.x.x.x:3333 ya da *.ts.net) geliştirme sunucusu sayfa betiklerini engellemesin;
  // engellerse tarayıcıda sayfa boş/ölü kalır.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "100.*.*.*", "*.ts.net", "*.local"],
};

export default withNextIntl(nextConfig);

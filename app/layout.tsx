import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getTheme, themeToCss } from "@/theme";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { RTL } from "@/i18n/config";

export const metadata: Metadata = {
  title: "Stüdyo OS",
  description: "Bağımsız film, animasyon ve kültür-sanat yayın stüdyosu",
  authors: [{ name: "Esat Kaya" }, { name: "Ahmet Argiş" }],
  creator: "Esat Kaya & Ahmet Argiş",
  applicationName: "Stüdyo OS",
  metadataBase: new URL("https://studyo-os.org"),
  appleWebApp: { capable: true, title: "Stüdyo OS", statusBarStyle: "black-translucent" },
  openGraph: { title: "Stüdyo OS", siteName: "Stüdyo OS", url: "https://studyo-os.org", images: ["/marka/studyo-os-logo.png"] },
};

export const viewport: Viewport = { themeColor: "#1a1512" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = getTheme(process.env.STUDYO_THEME);
  const locale = await getLocale();
  return (
    <html lang={locale} dir={RTL.has(locale) ? "rtl" : "ltr"} data-theme={theme.id}>
      <head>
        <style id="studyo-theme" dangerouslySetInnerHTML={{ __html: themeToCss(theme) }} />
      </head>
      <body className="antialiased">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}

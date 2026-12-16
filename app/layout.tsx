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
  icons: {
    icon: [
      { url: "/marka/sistem/favicon.svg", type: "image/svg+xml" },
      { url: "/marka/sistem/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/marka/sistem/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/marka/sistem/favicon-48.png", sizes: "48x48", type: "image/png" },
    ],
    apple: [{ url: "/marka/sistem/apple-touch-icon-180.png", sizes: "180x180" }],
  },
  openGraph: {
    title: "Stüdyo OS",
    siteName: "Stüdyo OS",
    url: "https://studyo-os.org",
    images: [{ url: "/marka/sistem/paylasim-og-1200x630.png", width: 1200, height: 630, alt: "Stüdyo OS · Hayal gücü iktidara" }],
  },
  twitter: { card: "summary_large_image", images: ["/marka/sistem/paylasim-og-1200x630.png"] },
};

export const viewport: Viewport = { themeColor: "#1e1611" };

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

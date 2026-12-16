import type { MetadataRoute } from "next";

/** PWA: telefonda "Ana ekrana ekle" ile uygulama gibi açılır. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Stüdyo OS",
    short_name: "Stüdyo OS",
    description: "Bağımsız film, animasyon ve kültür-sanat yayın stüdyosu · studyo-os.org",
    start_url: "/",
    display: "standalone",
    background_color: "#1e1611",
    theme_color: "#1e1611",
    lang: "tr",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

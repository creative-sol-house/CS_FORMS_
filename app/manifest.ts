import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LEADS-Management@CSH",
    short_name: "LEADS",
    start_url: "/sol-ad-dash",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#000000",
    icons: [
      { src: "/icons/icon-192-v2.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512-v2.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

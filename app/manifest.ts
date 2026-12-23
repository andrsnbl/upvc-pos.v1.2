import type { MetadataRoute } from "next";

// Manifest PWA: membuat aplikasi bisa dipasang di laptop (Chrome/Edge) dan Android.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "uPVC Master POS",
    short_name: "uPVC POS",
    description: "Kalkulator harga custom uPVC dan panel admin toko.",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f8fafc",
    theme_color: "#4f46e5",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

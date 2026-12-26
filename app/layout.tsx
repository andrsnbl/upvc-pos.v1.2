import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./dark.css";
import "./ui.css";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import PwaRegister from "@/components/PwaRegister";

export const metadata: Metadata = {
  title: "uPVC Master POS — Sistem Kasir & Admin Toko uPVC",
  description:
    "Kalkulator harga custom uPVC dan panel admin toko: master data, penjualan, dan pelunasan.",
  applicationName: "uPVC Master POS",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "uPVC POS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#4f46e5",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-slate-50 text-slate-800 antialiased min-h-screen flex flex-col font-sans">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}

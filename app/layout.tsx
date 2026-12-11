import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "uPVC Master POS — Sistem Kasir & Admin Toko uPVC",
  description:
    "Kalkulator harga custom uPVC dan panel admin toko: master data, penjualan, dan pelunasan.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <head>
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
      </body>
    </html>
  );
}

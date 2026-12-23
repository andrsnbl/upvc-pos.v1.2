"use client";

import { useEffect } from "react";

/** Mendaftarkan service worker (hanya di produksi agar tidak mengganggu `next dev`). */
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((e) => console.warn("Service worker gagal didaftarkan:", e));
  }, []);
  return null;
}

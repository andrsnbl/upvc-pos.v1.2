"use client";

import { useEffect, useState } from "react";

// Peristiwa non-standar milik Chrome/Edge/Android
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Tombol "Pasang aplikasi"; hanya muncul bila browser mengizinkan pemasangan dan belum terpasang. */
export default function InstallButton() {
  const [evt, setEvt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallPromptEvent);
    };
    const onInstalled = () => setEvt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!evt) return null;

  async function install() {
    if (!evt) return;
    try {
      await evt.prompt();
      await evt.userChoice;
    } catch {
      /* dibatalkan */
    }
    setEvt(null); // peristiwa hanya bisa dipakai sekali
  }

  return (
    <button
      type="button"
      onClick={install}
      title="Pasang aplikasi di perangkat ini"
      className="h-9 px-2.5 sm:px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" />
      </svg>
      <span className="hidden sm:inline">Pasang</span>
      <span className="sr-only sm:hidden">Pasang aplikasi</span>
    </button>
  );
}

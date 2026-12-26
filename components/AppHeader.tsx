"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import InstallButton from "./InstallButton";
import Icon from "./Icon";

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  return online;
}

export default function AppHeader() {
  const { db, mode, ownerAuthed, isRemote, requestSwitchMode, logoutOwner } = useStore();
  const online = useOnline();

  const status = !online
    ? { cls: "warn", text: "Offline", title: "Tidak ada koneksi internet" }
    : isRemote
      ? { cls: "ok", text: "Tersambung", title: "Data tersimpan di server (Supabase)" }
      : { cls: "gray", text: "Mode lokal", title: "Data hanya tersimpan di browser ini" };

  return (
    <header className="u-hdr">
      <div className="max-w-[1480px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Logo logo={db.settings.logo} name={db.settings.storeName} className="w-9 h-9 sm:w-10 sm:h-10 shrink-0" />
          <div className="min-w-0 leading-tight">
            <div className="text-sm sm:text-[15px] font-extrabold truncate max-w-[150px] sm:max-w-xs" style={{ color: "var(--text)" }}>
              {db.settings.storeName}
            </div>
            <div className="hidden sm:block text-[11px] u-muted">Kasir &amp; Admin uPVC</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <span className={`u-pill ${status.cls}`} title={status.title} role="status">
            {status.text}
          </span>
          <InstallButton />
          <ThemeToggle />
          <nav
            className={`u-seg ${mode === "kasir" ? "hidden sm:inline-flex" : ""}`}
            aria-label="Pilih tampilan"
          >
            <button type="button" className={mode === "kasir" ? "on" : ""} onClick={() => requestSwitchMode("kasir")}>
              <Icon name="cart" size={15} /> Kasir
            </button>
            <button type="button" className={mode === "owner" ? "on" : ""} onClick={() => requestSwitchMode("owner")}>
              <Icon name={ownerAuthed ? "grid" : "user"} size={15} /> Owner
            </button>
          </nav>
          {ownerAuthed && (
            <button
              type="button"
              onClick={logoutOwner}
              className="u-btn sm danger hidden sm:inline-flex"
              title="Keluar dari mode Owner"
            >
              <Icon name="logout" size={15} /> Keluar
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

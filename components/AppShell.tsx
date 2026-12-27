"use client";

import { StoreProvider, useStore } from "@/lib/store";
import AppHeader from "./AppHeader";
import KasirView from "./KasirView";
import OwnerView from "./OwnerView";
import DeviceGate from "./DeviceGate";
import { ConfirmModal, LoginModal, Toast } from "./Modals";

function Inner() {
  const { mode, hydrated, ownerAuthed, loadError, reload, isRemote, deviceState } = useStore();
  const showOwner = mode === "owner" && ownerAuthed;

  return (
    <>
      <AppHeader />
      {!hydrated ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
          Memuat data toko…
        </div>
      ) : loadError ? (
        // Jangan tampilkan kalkulator dengan data bawaan: harganya bisa keliru.
        <div className="flex-1 flex items-center justify-center px-4">
          <div role="alert" className="max-w-md text-center space-y-3 bg-white border border-rose-200 rounded-2xl p-6 shadow-sm">
            <h2 className="text-base font-bold text-rose-700">Data toko tidak bisa dimuat</h2>
            <p className="text-sm text-slate-600 break-words">{loadError}</p>
            <p className="text-xs text-slate-500">Periksa koneksi internet, lalu coba lagi.</p>
            <button
              type="button"
              onClick={reload}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
            >
              Coba lagi
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* KasirView tetap ter-mount (hanya disembunyikan) agar keranjang,
              data pelanggan, dan input ukuran tidak hilang saat berpindah ke
              panel Owner lalu kembali. `contents` menjaga layout flex induk. */}
          {isRemote && deviceState !== "enrolled" ? (
            !showOwner && <DeviceGate />
          ) : (
            <div className={showOwner ? "hidden" : "contents"} aria-hidden={showOwner}>
              <KasirView />
            </div>
          )}
          {showOwner && <OwnerView />}
        </>
      )}
      <LoginModal />
      <ConfirmModal />
      <Toast />
    </>
  );
}

export default function AppShell() {
  return (
    <StoreProvider>
      <Inner />
    </StoreProvider>
  );
}

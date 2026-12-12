"use client";

import { StoreProvider, useStore } from "@/lib/store";
import AppHeader from "./AppHeader";
import KasirView from "./KasirView";
import OwnerView from "./OwnerView";
import { ConfirmModal, LoginModal, Toast } from "./Modals";

function Inner() {
  const { mode, hydrated, ownerAuthed } = useStore();
  const showOwner = mode === "owner" && ownerAuthed;

  return (
    <>
      <AppHeader />
      {!hydrated ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
          Memuat data toko…
        </div>
      ) : (
        <>
          {/* KasirView tetap ter-mount (hanya disembunyikan) agar keranjang,
              data pelanggan, dan input ukuran tidak hilang saat berpindah ke
              panel Owner lalu kembali. `contents` menjaga layout flex induk. */}
          <div className={showOwner ? "hidden" : "contents"} aria-hidden={showOwner}>
            <KasirView />
          </div>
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

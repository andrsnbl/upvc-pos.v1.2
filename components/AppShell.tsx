"use client";

import { StoreProvider, useStore } from "@/lib/store";
import AppHeader from "./AppHeader";
import KasirView from "./KasirView";
import OwnerView from "./OwnerView";
import { ConfirmModal, LoginModal, Toast } from "./Modals";

function Inner() {
  const { mode, hydrated, ownerAuthed } = useStore();

  return (
    <>
      <AppHeader />
      {!hydrated ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
          Memuat data toko…
        </div>
      ) : mode === "owner" && ownerAuthed ? (
        <OwnerView />
      ) : (
        <KasirView />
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

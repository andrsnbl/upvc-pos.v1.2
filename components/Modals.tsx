"use client";

import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import {
  LOCK_SECONDS,
  MAX_ATTEMPTS,
  MIN_PASSWORD_LENGTH,
  getFailCount,
  getLockUntil,
} from "@/lib/auth";
import { ModalShell, btnDanger, btnGhost, btnPrimary, inputCls, labelCls } from "./ui";

export function Toast() {
  const { toast } = useStore();
  if (!toast) return null;
  return (
    <div
      role="status"
      className="fixed bottom-24 lg:bottom-5 left-1/2 -translate-x-1/2 z-[80] bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-medium max-w-[92%]"
    >
      <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
      <span>{toast}</span>
    </div>
  );
}

export function PasswordInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  inputRef,
  autoComplete,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  autoComplete?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        ref={inputRef}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        className={`${inputCls} pr-16`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-indigo-600 hover:bg-slate-100"
      >
        {show ? "Sembunyi" : "Lihat"}
      </button>
    </div>
  );
}


export function LoginModal() {
  const { loginOpen, closeLogin, hasPassword, loginOwner, setupOwner } = useStore();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (loginOpen) {
      setPw("");
      setPw2("");
      setError("");
      setBusy(false);
      // Status kunci dibaca dari penyimpanan, bukan dari state modal
      const until = getLockUntil();
      setLockedUntil(until);
      setNow(Date.now());
      if (until > 0) setError("Terlalu banyak percobaan. Silakan tunggu hingga hitungan mundur selesai.");
    }
  }, [loginOpen]);

  // Hitung mundur saat terkunci
  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockedUntil) {
        clearInterval(t);
        setLockedUntil(0);
        setError(""); // pesan "terkunci" tidak boleh tersisa setelah kunci berakhir
      }
    }, 500);
    return () => clearInterval(t);
  }, [lockedUntil]);

  if (!loginOpen) return null;

  const lockLeft = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const locked = lockLeft > 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || locked) return;
    setError("");

    if (!hasPassword) {
      if (pw.length < MIN_PASSWORD_LENGTH) {
        setError(`Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`);
        return;
      }
      if (pw !== pw2) {
        setError("Konfirmasi kata sandi tidak sama.");
        return;
      }
      setBusy(true);
      await setupOwner(pw);
      setBusy(false);
      return;
    }

    setBusy(true);
    const ok = await loginOwner(pw);
    setBusy(false);
    if (!ok) {
      setPw("");
      const until = getLockUntil();
      if (until > 0) {
        setLockedUntil(until);
        setNow(Date.now());
        setError(`Terlalu banyak percobaan. Coba lagi dalam ${LOCK_SECONDS} detik.`);
      } else {
        setError(`Kata sandi salah. Sisa percobaan: ${Math.max(0, MAX_ATTEMPTS - getFailCount())}.`);
      }
      inputRef.current?.focus();
    }
  }

  return (
    <ModalShell
      title={hasPassword ? "Masuk sebagai Owner" : "Buat Kata Sandi Owner"}
      subtitle={
        hasPassword
          ? "Masukkan kata sandi untuk membuka panel admin."
          : "Pertama kali masuk: buat kata sandi untuk melindungi panel admin."
      }
      onClose={closeLogin}
      maxW="max-w-sm"
      z="z-[55]"
    >
      <form onSubmit={submit} className="space-y-4 pt-1">
        <div className="flex items-center gap-3 p-3 rounded-2xl bg-indigo-50 border border-indigo-100">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <p className="text-[11px] text-indigo-900 leading-relaxed">
            Area ini berisi harga, omzet, dan data pelanggan. Hanya pemilik toko yang perlu mengaksesnya.
          </p>
        </div>

        <div>
          <label className={labelCls}>{hasPassword ? "Kata sandi" : "Kata sandi baru"}</label>
          <PasswordInput
            inputRef={inputRef}
            value={pw}
            onChange={setPw}
            autoFocus
            placeholder={hasPassword ? "Masukkan kata sandi" : `Minimal ${MIN_PASSWORD_LENGTH} karakter`}
            autoComplete={hasPassword ? "current-password" : "new-password"}
          />
        </div>

        {!hasPassword && (
          <div>
            <label className={labelCls}>Ulangi kata sandi</label>
            <PasswordInput value={pw2} onChange={setPw2} placeholder="Ketik ulang kata sandi" autoComplete="new-password" />
          </div>
        )}

        {(error || locked) && (
          <p role="alert" className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">
            {locked ? `Terlalu banyak percobaan. Coba lagi dalam ${lockLeft} detik.` : error}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button type="button" onClick={closeLogin} className={btnGhost}>
            Batal
          </button>
          <button type="submit" disabled={busy || locked || !pw} className={btnPrimary}>
            {busy ? "Memproses…" : hasPassword ? "Masuk" : "Simpan & Masuk"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ConfirmModal() {
  const { confirm, closeConfirm } = useStore();
  if (!confirm) return null;
  return (
    <ModalShell title={confirm.title} onClose={closeConfirm} maxW="max-w-sm" z="z-[58]">
      <p className="text-sm text-slate-600 leading-relaxed">{confirm.message}</p>
      <div className="grid grid-cols-2 gap-2.5 pt-5">
        <button type="button" onClick={closeConfirm} className={btnGhost}>
          Batal
        </button>
        <button
          type="button"
          onClick={() => {
            confirm.onYes();
            closeConfirm();
          }}
          className={btnDanger}
        >
          Ya, Lanjutkan
        </button>
      </div>
    </ModalShell>
  );
}

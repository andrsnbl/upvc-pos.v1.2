"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import Icon from "./Icon";

/** Layar untuk perangkat yang belum terdaftar (mode Supabase): kasir memasukkan kode dari Owner. */
export default function DeviceGate() {
  const { enrollDevice, ownerAuthed, ownerRegisterDevice, requestSwitchMode } = useStore();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!name.trim()) {
      setError("Beri nama perangkat ini, misalnya “Tablet Kasir 1”.");
      return;
    }
    setBusy(true);
    if (ownerAuthed) {
      await ownerRegisterDevice(name.trim());
    } else {
      if (code.replace(/[^A-Za-z0-9]/g, "").length < 8) {
        setBusy(false);
        setError("Masukkan kode 8 karakter dari Owner.");
        return;
      }
      const r = await enrollDevice(code, name.trim());
      if (!r.ok) setError(r.message);
    }
    setBusy(false);
  }

  return (
    <div className="flex-1 u-page flex items-start sm:items-center justify-center px-4 py-8">
      <div className="u-card w-full max-w-md p-6 sm:p-7 space-y-5">
        <div className="space-y-1.5">
          <span className="u-pill pri nodot"><Icon name="settings" size={13} /> Perangkat belum terdaftar</span>
          <h1 className="text-xl font-extrabold tracking-tight">Daftarkan perangkat kasir</h1>
          <p className="text-sm u-muted">
            {ownerAuthed
              ? "Anda masuk sebagai Owner. Daftarkan perangkat ini agar bisa dipakai untuk kasir."
              : "Minta kode pendaftaran ke Owner (menu Owner → Kasir & perangkat), lalu masukkan di sini. Kode berlaku 10 menit dan hanya sekali pakai."}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          {!ownerAuthed && (
            <div>
              <label htmlFor="g-code" className="u-lbl">Kode pendaftaran</label>
              <div className="u-field big">
                <input
                  id="g-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={12}
                  style={{ letterSpacing: "0.12em" }}
                />
              </div>
            </div>
          )}
          <div>
            <label htmlFor="g-name" className="u-lbl">Nama perangkat</label>
            <div className="u-field">
              <input id="g-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tablet Kasir 1" maxLength={60} autoComplete="off" />
            </div>
          </div>
          {error && <div role="alert" className="u-note bad"><Icon name="alert" size={16} /> {error}</div>}
          <button type="submit" disabled={busy} className="u-btn pri w-full" style={{ height: 46 }}>
            <Icon name="check" size={17} /> {busy ? "Memproses…" : ownerAuthed ? "Daftarkan perangkat ini" : "Daftarkan"}
          </button>
        </form>

        {!ownerAuthed && (
          <button type="button" onClick={() => requestSwitchMode("owner")} className="u-btn w-full sm">
            <Icon name="user" size={15} /> Saya Owner, masuk dulu
          </button>
        )}
      </div>
    </div>
  );
}

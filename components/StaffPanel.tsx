"use client";

import { useCallback, useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import * as remote from "@/lib/remote";
import { formatDateTime } from "@/lib/format";
import Icon from "./Icon";

function errText(e: unknown) {
  return e instanceof Error ? e.message : "Terjadi kesalahan.";
}

/** Owner: kelola kasir (nama + PIN) dan perangkat kasir terdaftar. Hanya mode Supabase. */
export default function StaffPanel() {
  const { isRemote, showToast, openConfirm, reload } = useStore();
  const [cashiers, setCashiers] = useState<remote.CashierRow[]>([]);
  const [devices, setDevices] = useState<remote.DeviceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const [formId, setFormId] = useState<string | null | undefined>(undefined); // undefined = tertutup, null = baru
  const [fName, setFName] = useState("");
  const [fPin, setFPin] = useState("");
  const [fBusy, setFBusy] = useState(false);
  const [fErr, setFErr] = useState("");

  const [code, setCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [codeBusy, setCodeBusy] = useState(false);

  const load = useCallback(async () => {
    if (!isRemote) return;
    try {
      const [c, d] = await Promise.all([remote.ownerListCashiers(), remote.ownerListDevices()]);
      setCashiers(c);
      setDevices(d);
      setErr("");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  }, [isRemote]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [code]);

  if (!isRemote) {
    return (
      <section className="u-card p-5 sm:p-6 space-y-2">
        <h2 className="text-lg font-extrabold tracking-tight">Kasir &amp; perangkat</h2>
        <div className="u-note info">
          <Icon name="info" size={16} /> Fitur ini aktif pada mode Supabase (data di server). Mode lokal tidak memakai kasir ber-PIN atau perangkat terdaftar.
        </div>
      </section>
    );
  }

  function openForm(c: remote.CashierRow | null) {
    setFormId(c ? c.id : null);
    setFName(c?.name ?? "");
    setFPin("");
    setFErr("");
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    if (fBusy || formId === undefined) return;
    setFErr("");
    if (!fName.trim()) return setFErr("Nama kasir wajib diisi.");
    if (formId === null && !/^\d{4,6}$/.test(fPin)) return setFErr("PIN kasir baru harus 4–6 digit angka.");
    if (formId !== null && fPin && !/^\d{4,6}$/.test(fPin)) return setFErr("PIN harus 4–6 digit angka.");
    setFBusy(true);
    try {
      const existing = cashiers.find((c) => c.id === formId);
      await remote.ownerSaveCashier(formId, fName.trim(), fPin || null, existing ? existing.active : true);
      showToast(formId === null ? "Kasir ditambahkan." : "Kasir diperbarui.");
      setFormId(undefined);
      await load();
      void reload();
    } catch (er) {
      setFErr(errText(er).replace(/^Gagal menyimpan kasir: /, ""));
    } finally {
      setFBusy(false);
    }
  }

  async function toggleCashier(c: remote.CashierRow) {
    try {
      await remote.ownerSaveCashier(c.id, c.name, null, !c.active);
      showToast(c.active ? `${c.name} dinonaktifkan.` : `${c.name} diaktifkan.`);
      await load();
      void reload();
    } catch (e) {
      showToast(errText(e), 6000);
    }
  }

  async function makeCode() {
    setCodeBusy(true);
    try {
      const r = await remote.ownerCreateEnrollCode();
      setCode({ code: r.code, expiresAt: new Date(r.expiresAt).getTime() });
      setNow(Date.now());
    } catch (e) {
      showToast(errText(e), 6000);
    } finally {
      setCodeBusy(false);
    }
  }

  async function toggleDevice(d: remote.DeviceRow) {
    try {
      await remote.ownerSetDeviceActive(d.id, !d.active);
      showToast(d.active ? `Akses "${d.name}" dicabut.` : `Akses "${d.name}" dipulihkan.`);
      await load();
    } catch (e) {
      showToast(errText(e), 6000);
    }
  }

  function removeDevice(d: remote.DeviceRow) {
    openConfirm("Hapus Perangkat", `Hapus "${d.name}" dari daftar? Riwayat transaksinya tetap menyimpan nama perangkat.`, () => {
      void (async () => {
        try {
          await remote.ownerDeleteDevice(d.id);
          showToast("Perangkat dihapus.");
          await load();
        } catch (e) {
          showToast(errText(e), 6000);
        }
      })();
    });
  }

  const left = code ? Math.max(0, Math.ceil((code.expiresAt - now) / 1000)) : 0;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">Kasir &amp; perangkat</h1>
        <p className="text-sm u-muted mt-0.5">Atur siapa yang boleh membuat transaksi dan dari perangkat mana.</p>
      </div>
      {err && <div role="alert" className="u-note bad"><Icon name="alert" size={16} /> {err}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="u-card p-4 sm:p-5 space-y-4" aria-label="Kasir">
          <div className="flex items-center justify-between gap-2">
            <h2 className="u-h2">Kasir</h2>
            <button type="button" className="u-btn sm pri" onClick={() => openForm(null)}><Icon name="plus" size={15} /> Tambah kasir</button>
          </div>

          {formId !== undefined && (
            <form onSubmit={submitForm} className="p-3.5 rounded-xl space-y-3" style={{ background: "var(--card2)", border: "1px solid var(--line)" }}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="s-name" className="u-lbl">Nama kasir</label>
                  <div className="u-field sm"><input id="s-name" value={fName} onChange={(e) => setFName(e.target.value)} maxLength={60} placeholder="Sari" autoComplete="off" /></div>
                </div>
                <div>
                  <label htmlFor="s-pin" className="u-lbl">{formId === null ? "PIN (4–6 digit)" : "PIN baru (kosongkan bila tidak diganti)"}</label>
                  <div className="u-field sm"><input id="s-pin" type="password" inputMode="numeric" maxLength={6} value={fPin} onChange={(e) => setFPin(e.target.value.replace(/\D/g, ""))} autoComplete="new-password" placeholder="••••" /></div>
                </div>
              </div>
              {fErr && <div role="alert" className="u-note bad"><Icon name="alert" size={16} /> {fErr}</div>}
              <div className="flex gap-2">
                <button type="submit" disabled={fBusy} className="u-btn sm pri">{fBusy ? "Menyimpan…" : "Simpan"}</button>
                <button type="button" className="u-btn sm" onClick={() => setFormId(undefined)}>Batal</button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="space-y-2" role="status" aria-busy="true"><span className="sr-only">Memuat…</span><div className="u-sk" style={{ height: 44 }} /><div className="u-sk" style={{ height: 44 }} /></div>
          ) : cashiers.length === 0 ? (
            <div className="u-note warn"><Icon name="alert" size={16} /> Belum ada kasir. Tambahkan minimal satu agar transaksi bisa disimpan.</div>
          ) : (
            <ul className="space-y-2">
              {cashiers.map((c) => (
                <li key={c.id} className="flex items-center gap-3 p-3 rounded-xl" style={{ background: "var(--card2)", border: "1px solid var(--line)", opacity: c.active ? 1 : 0.65 }}>
                  <span className="u-step" style={{ width: 32, height: 32, borderRadius: 10 }}><Icon name="user" size={16} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[13.5px] truncate">{c.name}</div>
                    <div className="flex gap-1.5 mt-0.5">
                      <span className={`u-pill ${c.active ? "ok" : "gray"}`}>{c.active ? "Aktif" : "Nonaktif"}</span>
                      {c.locked && <span className="u-pill warn">PIN terkunci</span>}
                    </div>
                  </div>
                  <button type="button" className="u-btn sm" onClick={() => openForm(c)}>Edit / ganti PIN</button>
                  <button type="button" className={`u-btn sm ${c.active ? "danger" : ""}`} onClick={() => toggleCashier(c)}>{c.active ? "Nonaktifkan" : "Aktifkan"}</button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11.5px] u-muted">Kasir yang dinonaktifkan tidak bisa menyimpan transaksi, tetapi riwayat transaksinya tetap tercatat atas namanya. 5 PIN salah mengunci kasir 5 menit; mengganti PIN membuka kunci.</p>
        </section>

        <section className="u-card p-4 sm:p-5 space-y-4" aria-label="Perangkat">
          <div className="flex items-center justify-between gap-2">
            <h2 className="u-h2">Perangkat terdaftar</h2>
            <button type="button" className="u-btn sm pri" onClick={makeCode} disabled={codeBusy}><Icon name="plus" size={15} /> {codeBusy ? "Membuat…" : "Buat kode pendaftaran"}</button>
          </div>

          {code && (
            <div className="rounded-xl p-4 text-center space-y-1" style={{ background: "var(--pri-soft)" }} role="status">
              <div className="text-[11.5px] font-bold" style={{ color: "var(--pri-text)" }}>Masukkan kode ini di perangkat kasir</div>
              <div className="text-3xl font-extrabold u-mono" style={{ letterSpacing: "0.12em", color: "var(--pri-text)" }} data-testid="enroll-code">{code.code}</div>
              <div className="text-xs u-muted">{left > 0 ? `Berlaku ${mm}:${ss} lagi, sekali pakai` : "Kode kedaluwarsa. Buat kode baru."}</div>
            </div>
          )}

          {loading ? (
            <div className="space-y-2" role="status" aria-busy="true"><span className="sr-only">Memuat…</span><div className="u-sk" style={{ height: 44 }} /><div className="u-sk" style={{ height: 44 }} /></div>
          ) : devices.length === 0 ? (
            <div className="u-note info"><Icon name="info" size={16} /> Belum ada perangkat. Buat kode lalu masukkan di tablet/HP kasir, atau daftarkan perangkat ini dari menu Kasir.</div>
          ) : (
            <ul className="space-y-2">
              {devices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 p-3 rounded-xl flex-wrap" style={{ background: "var(--card2)", border: "1px solid var(--line)", opacity: d.active ? 1 : 0.65 }}>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[13.5px] truncate">{d.name}</div>
                    <div className="text-[11.5px] u-muted">
                      Terakhir aktif: {d.lastSeenAt ? formatDateTime(new Date(d.lastSeenAt)) : "belum pernah"}
                    </div>
                  </div>
                  <span className={`u-pill ${d.active ? "ok" : "gray"}`}>{d.active ? "Aktif" : "Dicabut"}</span>
                  <button type="button" className={`u-btn sm ${d.active ? "danger" : ""}`} onClick={() => toggleDevice(d)}>{d.active ? "Cabut akses" : "Pulihkan"}</button>
                  <button type="button" className="u-iconbtn" style={{ width: 34, height: 34 }} onClick={() => removeDevice(d)} aria-label={`Hapus ${d.name}`}><Icon name="x" size={15} /></button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11.5px] u-muted">Perangkat yang aksesnya dicabut langsung tidak bisa melihat harga maupun menyimpan transaksi. Jika perangkat hilang, cabut akses di sini.</p>
        </section>
      </div>
    </div>
  );
}

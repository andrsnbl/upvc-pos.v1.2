/* eslint-disable @next/next/no-img-element */

/** Logo toko: gambar unggahan Owner, atau ikon bawaan bila belum ada. */
export default function Logo({ logo, name, className = "" }: { logo?: string; name: string; className?: string }) {
  if (logo) {
    return (
      <img
        src={logo}
        alt={`Logo ${name}`}
        style={{ backgroundColor: "#fff" }} /* tetap putih di mode gelap agar logo gelap terbaca */
        className={`object-contain bg-white rounded-xl border border-slate-200 ${className}`}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 ${className}`}
    >
      <svg className="w-1/2 h-1/2" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <line x1="12" y1="3" x2="12" y2="21" />
        <line x1="4" y1="12" x2="20" y2="12" />
      </svg>
    </div>
  );
}

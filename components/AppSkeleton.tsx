/** Kerangka tampilan kasir yang muncul selagi data toko dimuat. Hanya tampilan, tanpa logika. */
export default function AppSkeleton() {
  return (
    <div className="flex-1 w-full max-w-[1480px] mx-auto px-3 sm:px-6 py-5 sm:py-7" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Memuat data toko…</span>
      <div aria-hidden="true">
        <div className="u-sk" style={{ height: 28, width: 260, maxWidth: "70%" }} />
        <div className="u-sk" style={{ height: 14, width: 360, maxWidth: "90%", marginTop: 12 }} />
        <div className="grid lg:grid-cols-[1fr_400px] gap-5 mt-6">
          <div className="u-card p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="u-sk" style={{ height: 22, width: 22, borderRadius: 7 }} />
              <div className="u-sk" style={{ height: 18, width: 150 }} />
            </div>
            <div className="flex gap-2">
              {[70, 60, 76, 64, 70].map((w, i) => (
                <div key={i} className="u-sk" style={{ height: 32, width: w, borderRadius: 999 }} />
              ))}
            </div>
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="rounded-2xl p-3 space-y-2" style={{ border: "1.5px solid var(--line)" }}>
                  <div className="u-sk" style={{ height: 64, borderRadius: 10 }} />
                  <div className="u-sk" style={{ height: 10, width: "55%" }} />
                  <div className="u-sk" style={{ height: 14, width: "85%" }} />
                  <div className="u-sk" style={{ height: 14, width: "40%", marginTop: 14 }} />
                </div>
              ))}
            </div>
          </div>
          <div className="hidden lg:block space-y-4">
            <div className="rounded-2xl p-5 space-y-3" style={{ background: "var(--navy)" }}>
              <div className="u-sk dark" style={{ height: 12, width: 130 }} />
              <div className="u-sk dark" style={{ height: 18, width: "75%" }} />
              <div className="u-sk dark" style={{ height: 12, width: "100%", marginTop: 14 }} />
              <div className="u-sk dark" style={{ height: 12, width: "100%" }} />
              <div className="u-sk dark" style={{ height: 34, width: "60%", marginTop: 14 }} />
              <div className="u-sk dark" style={{ height: 44, width: "100%", borderRadius: 12, marginTop: 8 }} />
            </div>
            <div className="u-card p-5 space-y-3">
              <div className="u-sk" style={{ height: 18, width: 140 }} />
              <div className="u-sk" style={{ height: 64, width: "100%", borderRadius: 12 }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

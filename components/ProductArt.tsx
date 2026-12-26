import type { Product } from "@/lib/types";

/** Ilustrasi garis sederhana sesuai jenis produk (pintu/jendela, swing/sliding/fixed, 1/2 daun). */
export default function ProductArt({ product, size = 1 }: { product: Pick<Product, "category" | "type" | "leaves">; size?: number }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.4,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  const { category, type, leaves } = product;
  const h = 52 * size;

  if (type === "Fixed") {
    return (
      <svg width={52 * size} height={h * 0.92} viewBox="0 0 52 48" {...common} aria-hidden="true">
        <rect x="5" y="4" width="42" height="40" rx="2.5" />
        <path d="m12 36 12-14M20 38l16-18" opacity=".5" />
      </svg>
    );
  }
  if (type === "Sliding") {
    return (
      <svg width={56 * size} height={h} viewBox="0 0 56 52" {...common} aria-hidden="true">
        <rect x="4" y="3" width="48" height="46" rx="2.5" />
        {leaves >= 2 ? <path d="M28 3v46" /> : null}
        <path d={leaves >= 2 ? "M16 26h8M32 26h8" : "M18 26h20"} />
      </svg>
    );
  }
  if (category === "Jendela") {
    return (
      <svg width={52 * size} height={h * 0.92} viewBox="0 0 52 48" {...common} aria-hidden="true">
        <rect x="5" y="4" width="42" height="40" rx="2.5" />
        {leaves >= 2 ? <path d="M26 4v40M5 24h42" /> : <path d="M5 24h42" />}
      </svg>
    );
  }
  // Pintu swing
  if (leaves >= 2) {
    return (
      <svg width={56 * size} height={h} viewBox="0 0 56 52" {...common} aria-hidden="true">
        <rect x="4" y="3" width="48" height="46" rx="2.5" />
        <path d="M28 3v46" />
        <rect x="9" y="8" width="14" height="16" rx="1.5" opacity=".55" />
        <rect x="33" y="8" width="14" height="16" rx="1.5" opacity=".55" />
      </svg>
    );
  }
  return (
    <svg width={46 * size} height={h} viewBox="0 0 46 52" {...common} aria-hidden="true">
      <rect x="9" y="3" width="28" height="46" rx="2.5" />
      <rect x="14" y="8" width="18" height="16" rx="1.5" opacity=".55" />
      <circle cx="31" cy="33" r="1.8" fill="currentColor" />
    </svg>
  );
}

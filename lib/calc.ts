import type {
  Addon,
  ColorOption,
  GlassOption,
  Product,
} from "./types";

export interface ChosenAddon {
  name: string;
  unit: string;
  qty: number;
  subtotal: number;
}

export interface CalcInput {
  wCm: number;
  hCm: number;
  qty: number;
  minArea: number;
  product?: Product;
  color?: ColorOption;
  glass?: GlassOption;
  addons: Addon[];
  addonQtys: Record<string, number>;
}

export interface CalcResult {
  product?: Product;
  color?: ColorOption;
  glass?: GlassOption;
  chosenAddons: ChosenAddon[];
  wCm: number;
  hCm: number;
  qty: number;
  actualArea: number;
  billedArea: number;
  isMinApplied: boolean;
  baseCost: number;
  colorCost: number;
  glassCost: number;
  addonCost: number;
  unitPrice: number;
  subtotal: number;
}

export function calculate(input: CalcInput): CalcResult {
  const { wCm, hCm, qty, minArea, product, color, glass, addons, addonQtys } =
    input;

  const actualArea = (wCm / 100) * (hCm / 100);
  const isMinApplied = actualArea > 0 && actualArea < minArea;
  const billedArea = actualArea === 0 ? 0 : Math.max(minArea, actualArea);

  const baseCost = product ? billedArea * product.pricePerSqm : 0;
  const colorCost = color ? billedArea * color.extraPerSqm : 0;
  const glassCost = glass ? billedArea * glass.pricePerSqm : 0;

  let addonCost = 0;
  const chosenAddons: ChosenAddon[] = [];
  addons.forEach((a) => {
    const aQty = addonQtys[a.id] || 0;
    if (aQty > 0) {
      addonCost += a.price * aQty;
      chosenAddons.push({
        name: a.name,
        unit: a.unit,
        qty: aQty,
        subtotal: a.price * aQty,
      });
    }
  });

  const unitPrice = baseCost + colorCost + glassCost + addonCost;
  const subtotal = unitPrice * qty;

  return {
    product,
    color,
    glass,
    chosenAddons,
    wCm,
    hCm,
    qty,
    actualArea,
    billedArea,
    isMinApplied,
    baseCost,
    colorCost,
    glassCost,
    addonCost,
    unitPrice,
    subtotal,
  };
}

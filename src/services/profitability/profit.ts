import type { ProfitBreakdown, ProfitSettings } from "@/types";
import { round } from "@/utils/stats";

export interface ProfitInput {
  price: number;
  /** Shipping stated by the listing; falls back to the configured default. */
  shippingPrice?: number;
  resalePrice: number | null;
}

/**
 * purchaseCost  = price + buyer fee (fixed + % of price) + inbound shipping
 * sellingFees   = resale × sellingFeePct + sellingFeeFixed
 * totalCost     = purchaseCost + outbound shipping + packaging + repair + other
 * grossProfit   = resale − purchaseCost
 * netProfit     = resale − totalCost − sellingFees
 * margin        = netProfit / resale
 * ROI           = netProfit / totalCost
 */
export function calculateProfit(input: ProfitInput, s: ProfitSettings): ProfitBreakdown {
  const buyerFees = round(s.buyerFeeFixed + input.price * s.buyerFeePct, 2);
  const inboundShipping = input.shippingPrice ?? s.inboundShipping;
  const purchaseCost = round(input.price + buyerFees + inboundShipping, 2);
  const totalCost = round(purchaseCost + s.outboundShipping + s.packaging + s.repair + s.other, 2);
  const resale = input.resalePrice;
  if (resale == null || !Number.isFinite(resale)) {
    return {
      purchasePrice: input.price,
      buyerFees,
      inboundShipping,
      purchaseCost,
      resalePrice: null,
      sellingFees: null,
      outboundShipping: s.outboundShipping,
      packaging: s.packaging,
      repair: s.repair,
      other: s.other,
      totalCost,
      grossProfit: null,
      netProfit: null,
      margin: null,
      roi: null,
    };
  }
  const sellingFees = round(resale * s.sellingFeePct + s.sellingFeeFixed, 2);
  const grossProfit = round(resale - purchaseCost, 2);
  const netProfit = round(resale - totalCost - sellingFees, 2);
  return {
    purchasePrice: input.price,
    buyerFees,
    inboundShipping,
    purchaseCost,
    resalePrice: round(resale, 2),
    sellingFees,
    outboundShipping: s.outboundShipping,
    packaging: s.packaging,
    repair: s.repair,
    other: s.other,
    totalCost,
    grossProfit,
    netProfit,
    margin: resale > 0 ? netProfit / resale : null,
    roi: totalCost > 0 ? netProfit / totalCost : null,
  };
}

/** Realized profit from a completed flip recorded by the user. */
export function realizedProfit(sale: { actualPurchasePrice?: number; actualSalePrice?: number; actualExtraCosts?: number; actualSaleFees?: number }): number | null {
  if (sale.actualPurchasePrice == null || sale.actualSalePrice == null) return null;
  return round(sale.actualSalePrice - sale.actualPurchasePrice - (sale.actualExtraCosts ?? 0) - (sale.actualSaleFees ?? 0), 2);
}

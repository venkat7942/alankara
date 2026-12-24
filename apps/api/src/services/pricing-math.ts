import { invalid } from "@/utilities/errors";

export type PricingInputs = {
  landedMinor: number;
  priceMinor: number;
  feeBp: number;
  feeFixedMinor: number;
  shippingMinor: number;
  discountBp?: number;
};
export type PricingResult = {
  netPriceMinor: number;
  feesMinor: number;
  grossProfitMinor: number;
  grossMarginBp: number;
  contributionMinor: number;
  contributionMarginBp: number;
  breakEvenMinor: number;
  discountImpactMinor: number;
};

/** Contribution = what is left of one sale after product cost, channel fees and the shipping you absorb. */
export function analyse(i: PricingInputs): PricingResult {
  const discount = i.discountBp ?? 0;
  const net = Math.round((i.priceMinor * (10000 - discount)) / 10000);
  if (net <= 0) throw invalid("The price after discount must be above zero.");
  const fees = Math.round((net * i.feeBp) / 10000) + i.feeFixedMinor;
  const gross = Math.round(net - i.landedMinor);
  const contribution = Math.round(net - i.landedMinor - fees - i.shippingMinor);
  return {
    netPriceMinor: net,
    feesMinor: fees,
    grossProfitMinor: gross,
    grossMarginBp: Math.round((gross * 10000) / net),
    contributionMinor: contribution,
    contributionMarginBp: Math.round((contribution * 10000) / net),
    breakEvenMinor: Math.ceil(((i.landedMinor + i.feeFixedMinor + i.shippingMinor) * 10000) / (10000 - i.feeBp)),
    discountImpactMinor: i.priceMinor - net,
  };
}
/** The lowest price that still leaves the wanted contribution margin after fees, shipping and an optional discount. */
export function suggestPrice(i: Omit<PricingInputs, "priceMinor"> & { targetMarginBp: number }): number {
  const left = 10000 - i.feeBp - i.targetMarginBp;
  if (left <= 0)
    throw invalid("Fees and target margin together leave nothing to cover the cost. Lower the target margin.");
  const net = ((i.landedMinor + i.feeFixedMinor + i.shippingMinor) * 10000) / left;
  return Math.ceil((net * 10000) / (10000 - (i.discountBp ?? 0)));
}

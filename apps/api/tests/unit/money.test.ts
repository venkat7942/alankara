import { describe, expect, it } from "vitest";
import { computeLanded } from "@/services/costing";
import { analyse, suggestPrice } from "@/services/pricing-math";
import { allocate, parseDecimal, toUsdMinor, unitCost } from "@/utilities/money";

describe("money", () => {
  it("converts exactly and rounds half away from zero", () => {
    expect(toUsdMinor(3_500_000, "0.012")).toBe(42000);
    expect(toUsdMinor(125, "0.02")).toBe(3);
    expect(toUsdMinor(-125, "0.02")).toBe(-3);
    expect(toUsdMinor(1000, "0.0067", 0)).toBe(670);
  });
  it("shares always add up to the total", () => {
    for (const total of [1, 7, 100, 9999, 1234567])
      for (const w of [[1, 1, 1], [3, 0, 5], [1, 999999, 3], [7]])
        expect(allocate(total, w).reduce((a, b) => a + b)).toBe(total);
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
  });
  it("refuses to share by nothing", () => expect(() => allocate(100, [0, 0])).toThrow("nothing to share"));
  it("reads provider decimals without floating point", () => {
    expect(parseDecimal("19.99")).toBe(1999);
    expect(parseDecimal("0.295")).toBe(30);
    expect(parseDecimal("-5")).toBe(-500);
    expect(() => parseDecimal("1e3")).toThrow();
  });
  it("keeps four decimals of unit cost", () => expect(unitCost(65000, 95)).toBe("684.2105"));
});
describe("pricing", () => {
  it("matches the worked example: 6.50 landed, 19.99 price, 1.00 fees, 5.00 shipping", () => {
    const r = analyse({ landedMinor: 650, priceMinor: 1999, feeBp: 0, feeFixedMinor: 100, shippingMinor: 500 });
    expect(r.contributionMinor).toBe(749);
    expect(r.contributionMarginBp).toBe(3747);
    expect(r.breakEvenMinor).toBe(1250);
  });
  it("a suggested price reaches the target margin", () => {
    for (const discountBp of [0, 1000]) {
      const i = { landedMinor: 650, feeBp: 290, feeFixedMinor: 30, shippingMinor: 500, discountBp };
      const r = analyse({ ...i, priceMinor: suggestPrice({ ...i, targetMarginBp: 4000 }) });
      expect(r.contributionMarginBp).toBeGreaterThanOrEqual(3995);
      expect(r.contributionMarginBp).toBeLessThanOrEqual(4010);
    }
  });
  it("says so when a margin is impossible", () =>
    expect(() =>
      suggestPrice({ landedMinor: 1, feeBp: 300, feeFixedMinor: 0, shippingMinor: 0, targetMarginBp: 9800 }),
    ).toThrow("Lower the target"));
});
describe("landed cost", () => {
  const lot = (id: string, accepted: number, lost: number, unit: number, weight: number) => ({
    lot_id: id,
    po_line_id: `line-${id}`,
    variant_id: id,
    sku: id,
    accepted,
    lost,
    unit_cost_minor: unit,
    fx_rate: "0.012",
    weight_g: weight,
  });
  const rows = [lot("a", 95, 5, 35000, 300), lot("b", 40, 0, 90000, 1200)];
  const cost = (allocation: string, manual: Record<string, number> | null = null) => [
    { id: "1", type: "freight", base_minor: 15001, allocation, manual_shares: manual },
  ];
  it("reconciles for every method", () => {
    for (const c of [
      cost("quantity"),
      cost("weight"),
      cost("value"),
      cost("manual", { "line-a": 5000, "line-b": 10001 }),
    ]) {
      const out = computeLanded(rows, c, false);
      expect(out.reduce((n, l) => n + l.expenses_minor, 0)).toBe(15001);
      expect(out.reduce((n, l) => n + l.purchase_minor, 0)).toBe(39900 + 43200);
    }
    expect(
      computeLanded(rows, cost("manual", { "line-a": 5000, "line-b": 10001 }), false).map((l) => l.expenses_minor),
    ).toEqual([5000, 10001]);
  });
  it("can carry the cost of lost units on the good ones", () =>
    expect(computeLanded(rows, [], true).reduce((n, l) => n + l.purchase_minor, 0)).toBe(39900 + 43200 + 2100));
  it("needs accepted units", () =>
    expect(() => computeLanded([lot("a", 0, 5, 1, 1)], [], false)).toThrow("No accepted units"));
});

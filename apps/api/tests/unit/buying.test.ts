import { describe, expect, it } from "vitest";
import { alreadyPaid, readLines, termsText, type Term } from "@alankara/shared/utilities/buying";
import { schedule } from "@/services/payment-schedule";
import { withTax } from "@/utilities/money";

describe("lines copied from a bill", () => {
  it.each([
    ["Pearl necklace\t10\t1200", "Pearl necklace", 10, 120000],
    ["Pearl necklace, 10, 1200.50", "Pearl necklace", 10, 120050],
    ["2. Brass lamp x 4 x ₹1,250/-", "Brass lamp", 4, 125000],
    ["Kondapalli set of 5 dolls   3   Rs. 850", "Kondapalli set of 5 dolls", 3, 85000],
    ["Brass bell 2024,5,250", "Brass bell 2024", 5, 25000],
    ['"Bell, brass",5,"Rs. 1,250.50"', "Bell, brass", 5, 125050],
    ["name,quantity,price\nBrass bell,5,250", "Brass bell", 5, 25000],
    ["Silk saree 20 1,500", "Silk saree", 20, 150000],
  ])("%s", (text, name, quantity, unit_cost_minor) =>
    expect(readLines(text)).toEqual({ lines: [{ name, quantity, unit_cost_minor }], unread: [] }),
  );
  it("gives back what it cannot read instead of guessing", () =>
    expect(readLines("Thank you, visit again\n\nPearl necklace, ten, 1200\nRefund,1,-250")).toEqual({
      lines: [],
      unread: ["Thank you, visit again", "Pearl necklace, ten, 1200", "Refund,1,-250"],
    }));
});
describe("payment schedule", () => {
  const terms: Term[] = [
    { label: "", due_when: "confirmed", due_on: null, percent_bp: 3000 },
    { label: "", due_when: "dispatched", due_on: null, percent_bp: 4000 },
    { label: "", due_when: "inspected", due_on: null, percent_bp: 3000 },
  ];
  const at = { total: 100001, credited: 0, paid: 0, reached: { confirmed: "2026-01-01" }, today: "2026-02-01" };
  it("adds up to the total and knows what is due", () => {
    const s = schedule(terms, at);
    expect(s.reduce((n, p) => n + p.amount_minor, 0)).toBe(100001);
    expect(s.map((p) => p.state)).toEqual(["due", "later", "later"]);
  });
  it("fills the first parts with payments and lowers the last with a credit", () => {
    const s = schedule(terms, { ...at, total: 100000, paid: 35000, credited: 32000 });
    expect(s.map((p) => [p.amount_minor, p.left_minor, p.state])).toEqual([
      [30000, 0, "paid"],
      [38000, 33000, "later"],
      [0, 0, "paid"],
    ]);
  });
  it("reads as a sentence", () =>
    expect(termsText(terms)).toBe(
      "30% when the order is confirmed, 40% when the goods are dispatched, 30% after the goods are checked",
    ));
});
it("shares tax by value and knows what a trade term covers", () => {
  expect(withTax(50000, 3000, 100000)).toBe(51500);
  expect(withTax(50000)).toBe(50000);
  expect(alreadyPaid("CIF", "freight")).toBe(true);
  expect(alreadyPaid("FOB", "freight")).toBe(false);
  expect(alreadyPaid("", "freight")).toBe(false);
});

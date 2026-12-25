/** One product on an order or a bill while it is being typed. */
export type Line = {
  key: string;
  variant_id: string | null;
  name: string;
  quantity: number | null;
  unit_cost_minor: number | null;
};
export const line = (l: Partial<Line> = {}): Line => ({
  key: Math.random().toString(36).slice(2, 9),
  variant_id: null,
  name: "",
  quantity: null,
  unit_cost_minor: null,
  ...l,
});

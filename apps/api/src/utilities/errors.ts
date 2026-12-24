export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
export const invalid = (message: string, details?: unknown) => new AppError(422, "invalid", message, details);
export const conflict = (message: string) => new AppError(409, "conflict", message);
export const notFound = (what: string) => new AppError(404, "not_found", `${what} was not found.`);
export const forbidden = () => new AppError(403, "forbidden", "Your role does not allow this.");

const CONSTRAINTS: Record<string, string> = {
  no_overselling: "Not enough free stock. Some of it is reserved for orders.",
  no_negative_stock: "Not enough stock.",
  no_negative_bin_stock: "Not enough stock in that bin.",
  variants_sku_key: "That SKU is already used.",
  variants_barcode_key: "That barcode is already used.",
  supplier_bills_supplier_id_supplier_invoice_number_key: "This supplier invoice number was already entered.",
};
/** Turns database errors into messages people can act on. Unknown errors stay unknown. */
export function translate(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  const e = error as { code?: string; message?: string; constraint_name?: string };
  if (e?.code === "P0001") return conflict(e.message ?? "That step is not allowed now.");
  if (e?.constraint_name && CONSTRAINTS[e.constraint_name]) return conflict(CONSTRAINTS[e.constraint_name]!);
  if (e?.code === "23505") return conflict("That already exists.");
  if (e?.code === "23503") return invalid("Something this refers to does not exist.");
  if (e?.code === "23514") return invalid("Those numbers do not add up. Check the quantities and amounts.");
  if (e?.code === "40001" || e?.code === "40P01")
    return conflict("Someone else changed this at the same moment. Try again.");
  return null;
}

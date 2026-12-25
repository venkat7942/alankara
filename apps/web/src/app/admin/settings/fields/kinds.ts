import type { FieldRow } from "@alankara/shared/dto/catalog";
export const KIND_WORDS: Record<FieldRow["kind"], string> = {
  choice: "One choice from a list",
  multi_choice: "Several choices from a list",
  text: "Short text",
  long_text: "Long text",
  number: "Number",
  date: "Date",
  yes_no: "Yes or no",
};

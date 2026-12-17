import { decryptField, encryptField } from "@/lib/security/crypto";

export function encName(value: string) {
  return encryptField(value.trim());
}

export function encNote(value: string | null | undefined) {
  return encryptField((value || "").trim());
}

export function dec(value: string | null | undefined) {
  return decryptField(value);
}

export function decryptTxRow<T extends {
  name: string;
  note?: string | null;
  personName?: string | null;
  categoryName?: string | null;
}>(row: T): T {
  return {
    ...row,
    name: decryptField(row.name),
    note: row.note != null ? decryptField(row.note) : row.note,
    personName: row.personName != null ? decryptField(row.personName) : row.personName,
    categoryName:
      row.categoryName != null ? decryptField(row.categoryName) : row.categoryName,
  };
}

export function matchesSearch(row: {
  name: string;
  note?: string | null;
  date?: string;
  currency?: string;
  personName?: string | null;
  categoryName?: string | null;
  income?: number;
  expense?: number;
}, q: string) {
  const term = q.trim().toLowerCase();
  if (!term) return true;
  const hay = [
    row.name,
    row.note,
    row.date,
    row.currency,
    row.personName,
    row.categoryName,
    row.income != null ? String(row.income) : "",
    row.expense != null ? String(row.expense) : "",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (hay.includes(term)) return true;
  const amount = Number(term.replace(",", ".").replace(/\s/g, ""));
  if (Number.isFinite(amount) && term !== "") {
    return row.income === amount || row.expense === amount;
  }
  return false;
}

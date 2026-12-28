import type { Account, ImportItem, ImportRow, Kind } from "./api";

/** Qué se va a hacer con un movimiento del resumen */
export type Decision = {
  action: "save" | "transfer" | "skip";
  /** Para `save`; se conserva al cambiar de acción, por si se vuelve atrás */
  categoryId: number | null;
  /** Para `transfer`: la otra cuenta propia */
  otherAccountId: number | null;
};

/** Por qué hay que mirarlo; `null` = la app ya pudo resolverlo sola */
export type Reason = "duplicate" | "transfer" | "category" | null;

/** Movimientos del mismo comercio, sentido y motivo, que se deciden juntos */
export type Group = {
  key: string;
  reason: Reason;
  kind: Kind;
  merchant: string;
  /** Posiciones en la lista del archivo */
  indexes: number[];
};

export function initialDecision(row: ImportRow, others: Account[]): Decision {
  const transfer = row.transfer && others.length > 0;
  return {
    action: row.duplicate ? "skip" : transfer ? "transfer" : "save",
    categoryId: row.category_id,
    otherAccountId: row.other_account_id ?? (others.length === 1 ? others[0].id : null),
  };
}

function reasonOf(row: ImportRow): Reason {
  if (row.duplicate) return "duplicate";
  if (row.transfer) return "transfer";
  return row.category_id === null ? "category" : null;
}

/** Los grupos con más movimientos primero. El motivo es el de entrada y no cambia al decidir:
 * así una tarjeta no salta de lugar mientras se la está usando. */
export function groupRows(rows: ImportRow[]): Group[] {
  const groups = new Map<string, Group>();
  rows.forEach((row, index) => {
    const reason = reasonOf(row);
    const key = JSON.stringify([reason, row.kind, row.merchant_key]);
    const group = groups.get(key);
    if (group) group.indexes.push(index);
    else groups.set(key, { key, reason, kind: row.kind, merchant: row.merchant, indexes: [index] });
  });
  return [...groups.values()].sort((a, b) => b.indexes.length - a.indexes.length);
}

/** Se va a guardar, pero le falta la categoría o la otra cuenta */
export const isIncomplete = (d: Decision) =>
  (d.action === "save" && d.categoryId === null) ||
  (d.action === "transfer" && d.otherAccountId === null);

/** Lo que se manda a guardar: todo menos lo que se eligió no importar */
export function toItems(rows: ImportRow[], decisions: Decision[]): ImportItem[] {
  return rows.flatMap((row, i): ImportItem[] => {
    const { action, categoryId, otherAccountId } = decisions[i];
    const { date, description, amount, kind } = row;
    if (action === "save" && categoryId !== null)
      return [{ date, description, amount, kind, category_id: categoryId }];
    if (action === "transfer" && otherAccountId !== null)
      return [{ date, description, amount, kind, other_account_id: otherAccountId }];
    return [];
  });
}

export const countMovements = (n: number) => (n === 1 ? "1 movimiento" : `${n} movimientos`);

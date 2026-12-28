import type { AmountJson, EntryResponse, TransactionKind, TransactionResponse } from "../types";

export const KIND_LABELS: Record<TransactionKind, string> = {
  income: "Income",
  expense: "Expense",
  transfer: "Transfer",
  opening_balance: "Opening balance",
  fee: "Fee",
  buy: "Buy",
  sell: "Sell",
  investment_income: "Investment income",
  unit_move: "Unit move",
  split: "Unit count change",
  correction: "Correction",
};

export interface Leg {
  accountId: string;
  accountName: string;
  code: string;
  amount: AmountJson | null;
  units: string | null;
}

/** The own-account side of a transaction (system accounts are bookkeeping, not places money sits). */
export function ownLegs(tx: TransactionResponse): Leg[] {
  return tx.entries
    .filter((e) => e.accountType !== "system")
    .map((e: EntryResponse) => ({
      accountId: e.accountId,
      accountName: e.accountName,
      code: e.code,
      amount: e.amount,
      units: e.units,
    }));
}

/** Kinds whose category says what the money was for (on a transfer it is only the fee's). */
const CATEGORY_TITLED: TransactionKind[] = ["income", "expense", "fee", "investment_income"];

/** One line that says what happened: the note, else the category, else the kind (and asset). */
export function title(tx: TransactionResponse): string {
  if (tx.note) return tx.note;
  if (tx.category && CATEGORY_TITLED.includes(tx.kind)) return tx.category.name;
  if (tx.asset) return `${KIND_LABELS[tx.kind]} ${tx.asset.name}`;
  return KIND_LABELS[tx.kind];
}

/** Expense and income totals by category, from the entries on the system income/expense accounts. */
export function categoryLines(tx: TransactionResponse): { name: string; amount: AmountJson }[] {
  return tx.entries
    .filter((e) => (e.systemRole === "income" || e.systemRole === "expense") && e.amount)
    .map((e) => ({ name: e.categoryName ?? (e.systemRole === "income" ? "Income" : "Expense"), amount: e.amount! }));
}

/** A row of a movement list: what it says, what goes under it, and how its amounts read. */
export interface RowView {
  title: string;
  /** under the title, only what the title leaves out */
  details: string[];
  /** one amount for a transfer that arrives as it left; otherwise each own leg this list shows */
  amounts: Leg[];
  /** whether the amounts carry their sign (a transfer shown once does not) */
  signed: boolean;
  /** spending reads in ink, income as money in, a move between your own accounts quietly */
  tone: "out" | "in" | "move";
}

const OUT: TransactionKind[] = ["expense", "fee"];
const IN: TransactionKind[] = ["income", "investment_income"];
/** kinds plain enough that the amount and the title say them */
const PLAIN: TransactionKind[] = ["expense", "income", "transfer"];
const sign = (leg: Leg) => (leg.amount && leg.amount.value.startsWith("-") ? -1 : 1);

/**
 * How a movement reads in a list (`accountId`: on that account's page). The title is the note, else
 * the category, else for a transfer the way it went ("mBank → EDO"; "To EDO" or "From ZEN" on an
 * account page; "ZEN: EUR → PLN" for an exchange in one account), else the kind. Under it, never
 * the title again: the kind only when it is not plain spending, income or a transfer, the category
 * of a noted movement, and where it happened. A transfer that arrives as it left shows one amount.
 */
export function rowView(tx: TransactionResponse, accountId?: string): RowView {
  const legs = ownLegs(tx);
  const from = legs.find((l) => l.amount && sign(l) < 0);
  const to = legs.find((l) => l.amount && sign(l) > 0);
  const transfer = tx.kind === "transfer" && from && to ? { from, to } : null;
  const way = (t: { from: Leg; to: Leg }) => {
    if (t.from.accountId === t.to.accountId) {
      // the same currency: between two accounts that were merged since
      if (t.from.code === t.to.code) return `Within ${t.from.accountName}`;
      return `${accountId ? "" : `${t.from.accountName}: `}${t.from.code} → ${t.to.code}`;
    }
    if (!accountId) return `${t.from.accountName} → ${t.to.accountName}`;
    return t.from.accountId === accountId ? `To ${t.to.accountName}` : `From ${t.from.accountName}`;
  };

  const title = tx.note
    ? tx.note
    : tx.category && CATEGORY_TITLED.includes(tx.kind)
      ? tx.category.name
      : transfer
        ? way(transfer)
        : tx.asset
          ? `${KIND_LABELS[tx.kind]} ${tx.asset.name}`
          : KIND_LABELS[tx.kind];

  const details: string[] = [];
  const kind = KIND_LABELS[tx.kind];
  if (!PLAIN.includes(tx.kind) && !title.startsWith(kind)) details.push(kind);
  if (tx.note && tx.category && CATEGORY_TITLED.includes(tx.kind)) details.push(tx.category.name);
  if (transfer) {
    if (tx.note) details.push(way(transfer));
  } else if (!accountId) {
    const places = [...new Set(legs.map((l) => l.accountName))];
    if (places.length > 0) details.push(places.join(" → "));
  }

  const shown = accountId ? legs.filter((l) => l.accountId === accountId) : legs;
  // a transfer between two accounts that arrives as it left, in this list's eyes: once, without a sign
  const once =
    !accountId && transfer && transfer.from.code === transfer.to.code && transfer.from.amount!.value.replace("-", "") === transfer.to.amount!.value;
  return {
    title,
    details,
    amounts: once ? [{ ...transfer.to }] : shown,
    signed: !once,
    tone: OUT.includes(tx.kind) ? "out" : IN.includes(tx.kind) ? "in" : "move",
  };
}

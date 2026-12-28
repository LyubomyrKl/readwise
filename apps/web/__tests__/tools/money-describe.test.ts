import { rowView } from "@tools/money/lib/describe";
import type { EntryResponse, TransactionKind, TransactionResponse } from "@tools/money/types";

const amount = (value: string, currency = "PLN") => ({ currency, value, minor: value.replace(/[-.]/g, "") });
const leg = (accountId: string, accountName: string, value: string, code = "PLN"): EntryResponse => ({
  id: `${accountId}-${code}-${value}`,
  accountId,
  accountName,
  accountType: "bank",
  systemRole: null,
  commodityId: code,
  code,
  amount: amount(value, code),
  units: null,
  categoryId: null,
  categoryName: null,
});
const tx = (kind: TransactionKind, entries: EntryResponse[], more: Partial<TransactionResponse> = {}): TransactionResponse => ({
  id: "t",
  date: "2026-11-28",
  kind,
  status: "posted",
  note: null,
  category: null,
  asset: null,
  correctsId: null,
  reversedBy: null,
  replacedBy: null,
  proposedBy: null,
  impliedRate: null,
  draft: null,
  entries,
  createdAt: "2026-11-28T10:00:00Z",
  postedAt: null,
  ...more,
});
const groceries = { id: "g", name: "Groceries" };

describe("a movement in a list", () => {
  it("says spending once: the category, and where; never 'Expense' again", () => {
    expect(rowView(tx("expense", [leg("p", "PrivatBank", "-357.00", "UAH")], { category: groceries }))).toMatchObject({
      title: "Groceries",
      details: ["PrivatBank"],
      signed: true,
      tone: "out",
    });
    // a note takes the title, the category goes under it
    expect(rowView(tx("expense", [leg("m", "mBank", "-45.20")], { category: groceries, note: "Lidl" })).details).toEqual(["Groceries", "mBank"]);
    // on the account's own page, not the account again
    expect(rowView(tx("expense", [leg("m", "mBank", "-45.20")], { category: groceries }), "m").details).toEqual([]);
  });

  it("reads income as money in", () => {
    expect(rowView(tx("income", [leg("p", "PKO BP", "4012.00", "USD")], { category: { id: "f", name: "FOP" } }))).toMatchObject({ title: "FOP", tone: "in" });
  });

  it("names a transfer by its way, and shows it once when it arrives as it left", () => {
    const t = tx("transfer", [leg("m", "mBank", "-26615.00"), leg("e", "EDO", "26615.00")]);
    const v = rowView(t);
    expect([v.title, v.details, v.signed, v.tone, v.amounts.map((a) => a.amount?.value)]).toEqual(["mBank → EDO", [], false, "move", ["26615.00"]]);
    // from each side on the accounts' pages, with its sign
    expect(rowView(t, "m")).toMatchObject({ title: "To EDO", signed: true });
    expect(rowView(t, "e").title).toBe("From mBank");
    expect(rowView(t, "e").amounts.map((a) => a.amount?.value)).toEqual(["26615.00"]);
    // a note takes the title, the way goes under it
    expect(rowView({ ...t, note: "Bonds" }).details).toEqual(["mBank → EDO"]);
  });

  it("shows both sides of an exchange, in one account or across currencies", () => {
    const exchange = tx("transfer", [leg("z", "ZEN", "-31.00", "EUR"), leg("z", "ZEN", "135.00", "PLN")]);
    expect(rowView(exchange)).toMatchObject({ title: "ZEN: EUR → PLN", signed: true });
    expect(rowView(exchange).amounts).toHaveLength(2);
    expect(rowView(exchange, "z").title).toBe("EUR → PLN");
    // between two accounts merged since: no "USD → USD"
    const within = tx("transfer", [leg("w", "Wise", "-1.00", "USD"), leg("w", "Wise", "1.00", "USD")]);
    expect(rowView(within).title).toBe("Within Wise");
    expect(rowView(within, "w").title).toBe("Within Wise");
  });

  it("names the kind when it is neither spending, income nor a transfer", () => {
    const buy = tx("buy", [leg("i", "IBKR", "-9650.36", "EUR")], { note: "VWCE 57 @ 169.22", asset: { id: "v", name: "VWCE" } });
    expect(rowView(buy)).toMatchObject({ title: "VWCE 57 @ 169.22", details: ["Buy", "IBKR"], tone: "move" });
    expect(rowView(tx("opening_balance", [leg("i", "IBKR", "1.98", "USD")])).details).toEqual(["IBKR"]);
  });
});

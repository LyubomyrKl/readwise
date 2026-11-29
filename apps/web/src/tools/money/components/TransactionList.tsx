"use client";

import Link from "next/link";
import { Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { rowView, type RowView } from "../lib/describe";
import { formatDate } from "../lib/format";
import { MONEY_ROUTES } from "../routes";
import type { TransactionResponse } from "../types";
import { Amount, Units } from "./Amount";

/** Picking rows instead of opening them: what is picked, and which rows can be. */
export interface RowSelection {
  picked: Set<string>;
  toggle: (tx: TransactionResponse) => void;
  can: (tx: TransactionResponse) => boolean;
}

/** Transactions grouped by day; each row opens its own page, or is picked while `selection` is on. */
export function TransactionList({
  items,
  highlightAccountId,
  emptyText = "No transactions yet.",
  selection,
}: {
  items: TransactionResponse[];
  /** on an account page: show only that account's legs */
  highlightAccountId?: string;
  emptyText?: string;
  selection?: RowSelection;
}) {
  if (items.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;

  const days = new Map<string, TransactionResponse[]>();
  for (const tx of items) days.set(tx.date, [...(days.get(tx.date) ?? []), tx]);

  return (
    <div className="space-y-4">
      {[...days.entries()].map(([date, txs]) => (
        <div key={date}>
          <div className="mb-1 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {formatDate(date)}
          </div>
          <ul className="divide-y rounded-lg border bg-card">
            {txs.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} highlightAccountId={highlightAccountId} selection={selection} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function TransactionRow({ tx, highlightAccountId, selection }: { tx: TransactionResponse; highlightAccountId?: string; selection?: RowSelection }) {
  const reversed = !!tx.reversedBy;
  const row = cn("flex items-start justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-muted/50", reversed && "opacity-60");
  if (selection) {
    const can = selection.can(tx);
    return (
      <li>
        <label className={cn(row, "gap-3", can ? "cursor-pointer" : "cursor-not-allowed")}>
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 shrink-0 accent-primary"
            checked={selection.picked.has(tx.id)}
            disabled={!can}
            onChange={() => selection.toggle(tx)}
            aria-label={`Pick ${rowView(tx, highlightAccountId).title}`}
          />
          <RowBody tx={tx} highlightAccountId={highlightAccountId} />
        </label>
      </li>
    );
  }
  return (
    <li>
      <Link href={MONEY_ROUTES.transaction(tx.id)} className={row}>
        <RowBody tx={tx} highlightAccountId={highlightAccountId} />
      </Link>
    </li>
  );
}

/** spending in ink, income as money in, a move between your own accounts quietly; red is left for what needs a look */
const TONE: Record<RowView["tone"], string> = {
  out: "text-foreground",
  in: "text-emerald-700 dark:text-emerald-400",
  move: "text-muted-foreground",
};

function RowBody({ tx, highlightAccountId }: { tx: TransactionResponse; highlightAccountId?: string }) {
  const view = rowView(tx, highlightAccountId);
  const reversed = !!tx.reversedBy;
  return (
    <>
      <div className="min-w-0 flex-1">
        <div className={cn("truncate text-sm font-medium", reversed && "line-through")}>{view.title}</div>
        {view.details.length > 0 || reversed || (tx.correctsId && tx.kind !== "correction") ? (
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {view.details.length > 0 ? <span className="truncate">{view.details.join(" · ")}</span> : null}
            {reversed ? (
              <Badge variant="secondary" className="gap-1">
                <Undo2 className="h-3 w-3" /> Reversed
              </Badge>
            ) : null}
            {tx.correctsId && tx.kind !== "correction" ? <Badge variant="secondary">Corrected</Badge> : null}
          </div>
        ) : null}
      </div>
      <div className={cn("flex shrink-0 flex-col items-end gap-0.5 text-sm", TONE[view.tone])}>
        {view.amounts.map((l) =>
          l.amount ? (
            <Amount key={`${l.accountId}-${l.code}`} amount={l.amount} signed={view.signed} muted />
          ) : (
            <Units key={`${l.accountId}-${l.code}`} units={l.units} code={l.code} />
          )
        )}
      </div>
    </>
  );
}

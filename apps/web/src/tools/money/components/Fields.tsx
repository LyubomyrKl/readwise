"use client";

import { cloneElement, isValidElement, useId, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { balancesFor, groupAccounts } from "../lib/accounts";
import { Amount } from "./Amount";
import { useAccounts, useCategories, useCurrencies, useHabits } from "../queries";
import type { AccountResponse, CategoryResponse } from "../types";

/** Radix Select cannot hold an empty value; this stands for "none". */
export const NONE = "__none";

export function Field({
  label,
  htmlFor,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  children: ReactNode;
}) {
  // ties the label to the control: an explicit id, else one generated and given to a single child
  const generated = useId();
  const single = isValidElement<{ id?: string }>(children) ? children : null;
  const id = htmlFor ?? single?.props.id ?? (single ? generated : undefined);
  const control = single && !single.props.id && !htmlFor ? cloneElement(single, { id }) : children;
  return (
    <div className={cn("space-y-1.5 min-w-0", className)}>
      <Label htmlFor={id}>{label}</Label>
      {control}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function AmountInput({
  id,
  value,
  onChange,
  placeholder = "0.00",
  allowNegative = false,
  className,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allowNegative?: boolean;
  className?: string;
}) {
  return (
    <Input
      id={id}
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      value={value}
      className={cn("tabular-nums", className)}
      onChange={(e) => {
        const next = e.target.value;
        const allowed = allowNegative ? /^[-+]?[\d\s.,']*$/ : /^[\d\s.,']*$/;
        if (allowed.test(next)) onChange(next);
      }}
    />
  );
}

export function DateInput({ id, value, onChange }: { id?: string; value: string; onChange: (value: string) => void }) {
  return <Input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} />;
}

export function CurrencySelect({
  id,
  value,
  onChange,
  only,
  exclude,
  placeholder = "Currency",
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** restrict to these codes (e.g. the account's sub-accounts) */
  only?: string[];
  /** leave these codes out (e.g. the ones already added) */
  exclude?: string[];
  placeholder?: string;
}) {
  const { data: currencies } = useCurrencies();
  const list = (currencies ?? []).filter((c) => (!only || only.includes(c.code)) && !exclude?.includes(c.code));
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full">
        {/* the code alone: the name is for the list, and in a narrow field it was cut ("USD · US D") */}
        <SelectValue placeholder={placeholder}>{value || undefined}</SelectValue>
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {list.map((c) => (
          <SelectItem key={c.code} value={c.code}>
            {c.code} <span className="text-muted-foreground">· {c.name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function accountLabel(a: Pick<AccountResponse, "name" | "institution">): string {
  return a.institution && a.institution.name !== a.name ? `${a.institution.name} · ${a.name}` : a.name;
}

export function AccountSelect({
  id,
  value,
  onChange,
  filter,
  placeholder = "Account",
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  filter?: (account: AccountResponse) => boolean;
  placeholder?: string;
}) {
  const { data: accounts } = useAccounts();
  const list = (accounts ?? []).filter((a) => !filter || filter(a));
  const groups = groupAccounts(list);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {groups.map(([group, items]) => (
          <SelectGroup key={group}>
            <SelectLabel>{group}</SelectLabel>
            {items.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

/** What an account holds, under its picker: the currency in use first and stronger. */
export function AccountBalances({ account, currency }: { account: AccountResponse | undefined; currency?: string }) {
  if (!account) return null;
  const list = balancesFor(account, currency);
  if (list.length === 0) return <span>No money in it yet</span>;
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5">
      <span>Balance</span>
      {list.map((b, i) => (
        <span key={b.subAccountId} className={i === 0 ? "font-medium text-foreground" : undefined}>
          {i > 0 ? <span aria-hidden>· </span> : null}
          <Amount amount={b.balance} muted={i > 0} />
        </span>
      ))}
    </span>
  );
}

/** The currencies an account holds (its currency sub-accounts). */
export function accountCurrencies(account: AccountResponse | undefined): string[] {
  return (account?.balances ?? []).filter((b) => b.kind === "currency").map((b) => b.commodityId);
}

export function categoryPath(category: CategoryResponse, all: CategoryResponse[]): string {
  const parent = category.parentId ? all.find((c) => c.id === category.parentId) : undefined;
  return parent ? `${parent.name} / ${category.name}` : category.name;
}

/** How many of the most used lately head the category list. */
const FREQUENT = 5;
/** A category appears twice (in Frequent and A to Z); the copy's value is marked, and the pick unmarked. */
const FREQUENT_PREFIX = "frequent:";

export function CategorySelect({
  id,
  kind,
  value,
  onChange,
  allowNone = true,
  placeholder = "Category",
  label,
  disabled = false,
}: {
  id?: string;
  kind: "income" | "expense";
  value: string;
  onChange: (value: string) => void;
  allowNone?: boolean;
  placeholder?: string;
  /** its name when no label points at it */
  label?: string;
  disabled?: boolean;
}) {
  const { data: categories } = useCategories();
  const { data: habits } = useHabits(kind);
  const all = categories ?? [];
  const list = all
    .filter((c) => c.kind === kind)
    .map((c) => ({ id: c.id, label: categoryPath(c, all) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  // the ones used often and lately first (frecency), then every category A to Z where it is expected
  const frequent = (habits?.categories ?? [])
    .map((id) => list.find((c) => c.id === id))
    .filter((c): c is (typeof list)[number] => !!c)
    .slice(0, FREQUENT);
  return (
    <Select
      value={value || (allowNone ? NONE : "")}
      onValueChange={(v) => onChange(v === NONE ? "" : v.startsWith(FREQUENT_PREFIX) ? v.slice(FREQUENT_PREFIX.length) : v)}
      disabled={disabled}
    >
      <SelectTrigger id={id} className="w-full" aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {frequent.length > 0 ? (
          <>
            <SelectGroup>
              <SelectLabel>Frequent</SelectLabel>
              {frequent.map((c) => (
                <SelectItem key={`frequent-${c.id}`} value={`${FREQUENT_PREFIX}${c.id}`}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectSeparator />
          </>
        ) : null}
        <SelectGroup>
          {frequent.length > 0 ? <SelectLabel>All categories</SelectLabel> : null}
          {allowNone ? (
            <SelectItem value={NONE}>
              <span className="text-muted-foreground">{kind === "income" ? "Other income" : "Other expenses"}</span>
            </SelectItem>
          ) : null}
          {list.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** A row of mutually exclusive buttons (form kinds, filters). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  scroll = false,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode }[];
  /** one row that scrolls sideways on narrow screens instead of wrapping */
  scroll?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn("inline-flex max-w-full gap-1 rounded-lg bg-muted p-1", scroll ? "flex-nowrap overflow-x-auto" : "flex-wrap", className)}
      role="tablist"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors",
            value === o.value ? "bg-background shadow-sm font-medium" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SimpleSelect<T extends string>({
  id,
  value,
  onChange,
  options,
  placeholder,
  className,
}: {
  id?: string;
  value: T | "";
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode }[];
  placeholder?: string;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger id={id} className={cn("w-full", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Every category in one list, grouped by kind, for filters; "" means all. */
export function CategoryFilterSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { data: categories } = useCategories();
  const all = categories ?? [];
  const group = (kind: "income" | "expense") =>
    all
      .filter((c) => c.kind === kind)
      .map((c) => ({ id: c.id, label: categoryPath(c, all) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder="All categories" />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        <SelectItem value={NONE}>All categories</SelectItem>
        {(["expense", "income"] as const).map((kind) => (
          <SelectGroup key={kind}>
            <SelectLabel>{kind === "expense" ? "Expenses" : "Income"}</SelectLabel>
            {group(kind).map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

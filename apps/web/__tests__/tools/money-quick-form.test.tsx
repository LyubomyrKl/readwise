import { Component, type ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { QuickMovementForm } from "@tools/money/components/QuickMovementForm";
import { moneyApi } from "@tools/money/api";
import type { AccountResponse } from "@tools/money/types";

jest.mock("@tools/money/api", () => ({
  moneyApi: {
    currencies: jest.fn(),
    accounts: { list: jest.fn() },
    categories: { list: jest.fn() },
    settings: { get: jest.fn() },
    movements: { habits: jest.fn() },
  },
}));

const api = moneyApi as unknown as {
  currencies: jest.Mock;
  accounts: { list: jest.Mock };
  categories: { list: jest.Mock };
  settings: { get: jest.Mock };
  movements: { habits: jest.Mock };
};

const balance = (code: string) => ({
  subAccountId: `sub-${code}`,
  commodityId: code,
  code,
  kind: "currency" as const,
  balance: { value: "1.00", currency: code, minor: "100" },
  units: null,
  number: null,
});
const wise = { id: "wise", name: "Wise", type: "bank", institution: null, archivedAt: null, balances: [balance("PLN"), balance("USD")] } as unknown as AccountResponse;

/** What the page shows when a component throws, as the app's error page does. */
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? <p>crashed: {(this.state.error as Error).message}</p> : this.props.children;
  }
}

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Boundary>
        <QuickMovementForm accountId="wise" onSubmit={jest.fn()} onSaved={jest.fn()} />
      </Boundary>
    </QueryClientProvider>
  );
}

describe("quick entry", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    api.accounts.list.mockResolvedValue([wise]);
    api.categories.list.mockResolvedValue([]);
    api.settings.get.mockResolvedValue({ baseCurrency: "PLN" });
    api.movements.habits.mockResolvedValue({ categories: [], accounts: [], toAccounts: [], lastAccountId: null, lastToAccountId: null, notes: [] });
  });
  afterEach(() => jest.restoreAllMocks());

  it("opens while the currencies are still loading, and picks the account's currency", async () => {
    let arrive: (list: unknown[]) => void = () => {};
    api.currencies.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    open();
    await waitFor(() => expect(screen.queryByText(/crashed/) ?? screen.getByRole("button", { name: "Wise" })).toBeInTheDocument());
    await act(async () => {});
    expect(screen.queryByText(/crashed/)).toBeNull();
    expect(screen.getAllByRole("combobox").some((c) => c.textContent === "PLN")).toBe(true);

    await act(async () => arrive([{ code: "PLN", name: "Polish Zloty", decimals: 2 }, { code: "USD", name: "US Dollar", decimals: 2 }]));
    expect(screen.queryByText(/crashed/)).toBeNull();
    expect(screen.getAllByRole("combobox").some((c) => c.textContent === "PLN")).toBe(true);
  });
});

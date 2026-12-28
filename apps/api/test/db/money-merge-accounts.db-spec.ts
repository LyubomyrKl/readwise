import type { TestingModule } from '@nestjs/testing';
import type { PrismaService } from '@platform/db/prisma.service';
import { AccountsService } from '@tools/money/accounts/accounts.service';
import { AssetsService } from '@tools/money/investments/assets.service';
import { DraftsService } from '@tools/money/drafts/drafts.service';
import { MovementsService } from '@tools/money/movements/movements.service';
import { RecurringService } from '@tools/money/recurring/recurring.service';
import { TransactionsService } from '@tools/money/transactions/transactions.service';
import { moneyHarness } from './money-harness';

/**
 * Merging accounts: mBank USD becomes the USD of mBank. Its currency moves over
 * with every entry; no posted transaction changes, the balances stay to the cent.
 */
describe('merging accounts', () => {
  let app: TestingModule;
  let prisma: PrismaService;
  let accounts: AccountsService;
  let movements: MovementsService;
  let userId: string;
  let pln: string;
  let usd: string;

  const on = '2026-01-01';
  const post = (kind: Parameters<MovementsService['post']>[1]['kind'], input: Record<string, unknown>) =>
    movements.post(userId, { kind, input }, { actor: 'user' });

  beforeAll(async () => {
    const h = await moneyHarness();
    app = h.app;
    prisma = h.prisma;
    userId = await h.newUser('merge');
    accounts = app.get(AccountsService);
    movements = app.get(MovementsService);
    pln = (await accounts.create(userId, { name: 'mBank PLN', type: 'bank', currencies: ['PLN'], openingBalances: [{ currency: 'PLN', amount: '1000.00', date: on }] })).id;
    usd = (await accounts.create(userId, { name: 'mBank USD', type: 'bank', currencies: ['USD'], numbers: [{ currency: 'USD', number: 'PL27 1140' }], openingBalances: [{ currency: 'USD', amount: '50.00', date: on }] })).id;
    await post('transfer', { date: '2026-01-05', fromAccountId: pln, fromCurrency: 'PLN', amountOut: '400.00', toAccountId: usd, toCurrency: 'USD', amountIn: '100.00' });
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: userId } });
    await app.close();
  });

  it('moves the currencies with their history and drops the emptied account', async () => {
    const entriesBefore = await prisma.moneyEntry.findMany({ where: { transaction: { userId } }, orderBy: { id: 'asc' } });
    const merged = await accounts.merge(userId, usd, pln, { name: 'mBank' });
    expect(merged.name).toBe('mBank');
    expect(merged.balances.map((b) => [b.commodityId, b.balance?.value, b.number])).toEqual([
      ['PLN', '600.00', null],
      ['USD', '150.00', 'PL27 1140'],
    ]);
    await expect(accounts.get(userId, usd)).rejects.toThrow(/not found/);
    // the ledger itself is untouched
    const entriesAfter = await prisma.moneyEntry.findMany({ where: { transaction: { userId } }, orderBy: { id: 'asc' } });
    expect(entriesAfter).toEqual(entriesBefore);
  });

  it('refuses different types, units, and an account into itself', async () => {
    const debt = (await accounts.create(userId, { name: 'Loan', type: 'debt', currencies: ['EUR'] })).id;
    await expect(accounts.merge(userId, debt, pln, {})).rejects.toThrow(/same type/);
    const ibkr = (await accounts.create(userId, { name: 'IBKR', type: 'investment', currencies: ['EUR'], openingBalances: [{ currency: 'EUR', amount: '500.00', date: on }] })).id;
    const xtb = (await accounts.create(userId, { name: 'XTB', type: 'investment', currencies: ['PLN'] })).id;
    const vwce = (await app.get(AssetsService).create(userId, { code: 'VWCE', name: 'VWCE', quoteCurrency: 'EUR' })).id;
    await post('buy', { date: '2026-02-02', accountId: ibkr, assetId: vwce, units: '1', total: '100.00', currency: 'EUR' });
    await expect(accounts.merge(userId, ibkr, xtb, {})).rejects.toThrow(/units/);
    await expect(accounts.merge(userId, pln, pln, {})).rejects.toThrow(/itself/);
  });
});

/**
 * Two accounts at the same bank, both with PLN and USD: the currencies both hold become one
 * balance. Posted entries stay on the row they were posted to, which points at the one it went
 * into, so nothing in the ledger changes (rule 4) and everything read adds up.
 */
describe('merging accounts that hold the same currencies', () => {
  let app: TestingModule;
  let prisma: PrismaService;
  let accounts: AccountsService;
  let movements: MovementsService;
  let transactions: TransactionsService;
  let userId: string;
  let old: string;
  let extra: string;
  let bank: string;
  let coffee: string;

  const post = (kind: Parameters<MovementsService['post']>[1]['kind'], input: Record<string, unknown>) =>
    movements.post(userId, { kind, input }, { actor: 'user' });
  const balancesOf = async (id: string) => (await accounts.get(userId, id)).balances.map((b) => [b.commodityId, b.balance?.value]);
  const ledger = () =>
    Promise.all([
      prisma.moneyEntry.findMany({ where: { transaction: { userId } }, orderBy: { id: 'asc' } }),
      prisma.moneyTransaction.findMany({ where: { userId, status: 'posted' }, orderBy: { id: 'asc' } }),
    ]);

  beforeAll(async () => {
    const h = await moneyHarness();
    app = h.app;
    prisma = h.prisma;
    userId = await h.newUser('merge-shared');
    accounts = app.get(AccountsService);
    movements = app.get(MovementsService);
    transactions = app.get(TransactionsService);
    old = (
      await accounts.create(userId, {
        name: 'Wise',
        type: 'bank',
        currencies: ['EUR', 'PLN', 'USD'],
        openingBalances: [
          { currency: 'EUR', amount: '20.00', date: '2026-01-01' },
          { currency: 'USD', amount: '10.00', date: '2026-01-01' },
        ],
      })
    ).id;
    extra = (
      await accounts.create(userId, {
        name: 'Wise',
        type: 'bank',
        currencies: ['PLN', 'USD'],
        numbers: [{ currency: 'USD', number: 'US 026' }],
        openingBalances: [{ currency: 'USD', amount: '5.00', date: '2026-02-01' }],
      })
    ).id;
    bank = (await accounts.create(userId, { name: 'mBank', type: 'bank', currencies: ['USD'], openingBalances: [{ currency: 'USD', amount: '100.00', date: '2026-01-01' }] })).id;
    coffee = (await post('expense', { date: '2026-02-05', accountId: extra, currency: 'USD', amount: '3.82', note: 'coffee' })).id;
    await post('transfer', { date: '2026-02-06', fromAccountId: old, fromCurrency: 'USD', amountOut: '1.00', toAccountId: extra, toCurrency: 'USD' });
    // what names the account by id outside the ledger: a recurring rule and a draft
    await app.get(RecurringService).create(userId, {
      name: 'Card fee',
      kind: 'expense',
      template: { accountId: extra, currency: 'USD', amount: '1.00' },
      schedule: 'FREQ=MONTHLY;BYMONTHDAY=10',
      startDate: '2027-01-10',
      autoPost: true,
    });
    await app.get(DraftsService).create(userId, { kind: 'expense', input: { date: '2026-02-07', accountId: extra, currency: 'USD', amount: '0.50', note: 'proposed' } }, { actor: 'token:x' });
  });

  afterAll(async () => {
    // the user goes with everything, the rows merged away included
    await prisma.user.delete({ where: { id: userId } });
    expect(await prisma.moneySubAccount.count({ where: { account: { userId } } })).toBe(0);
    await app.close();
  });

  it('adds the shared currencies up in one balance each, and changes nothing posted', async () => {
    const before = await ledger();
    const history = (await transactions.list(userId, {})).items.length;
    const merged = await accounts.merge(userId, extra, old, {});
    // USD: 10 - 1 here, 5 - 3.82 + 1 there
    expect(merged.balances.map((b) => [b.commodityId, b.balance?.value, b.number])).toEqual([
      ['EUR', '20.00', null],
      ['PLN', '0.00', null],
      ['USD', '11.18', 'US 026'],
    ]);
    await expect(accounts.get(userId, extra)).rejects.toThrow(/not found/);
    expect(await ledger()).toEqual(before);
    // one history, under the account that stays; the past reads the same way
    expect((await transactions.list(userId, {})).items).toHaveLength(history);
    const notes = (await transactions.list(userId, { accountId: old })).items.map((t) => t.note);
    expect(notes).toContain('coffee');
    expect((await accounts.get(userId, old, new Date('2026-02-01'))).balances.find((b) => b.commodityId === 'USD')?.balance?.value).toBe('15.00');
    expect((await accounts.list(userId)).filter((a) => a.name === 'Wise')).toHaveLength(1);
  });

  it('goes on in one place: new movements, a number, adding the currency again, a reversal', async () => {
    await post('expense', { date: '2026-02-08', accountId: old, currency: 'USD', amount: '1.18' });
    expect(await balancesOf(old)).toEqual([['EUR', '20.00'], ['PLN', '0.00'], ['USD', '10.00']]);
    await accounts.addCurrency(userId, old, 'USD');
    const numbered = await accounts.setNumber(userId, old, 'USD', 'US 111');
    expect(numbered.balances.map((b) => [b.commodityId, b.number])).toEqual([['EUR', null], ['PLN', null], ['USD', 'US 111']]);
    // a movement made on the account that went away is undone on the one it went into
    await transactions.reverse(userId, coffee, {});
    expect(await balancesOf(old)).toEqual([['EUR', '20.00'], ['PLN', '0.00'], ['USD', '13.82']]);
  });

  it('takes the recurring movements and the drafts along', async () => {
    const [rule] = await app.get(RecurringService).list(userId);
    expect(rule.template).toMatchObject({ accountId: old, amount: '1.00' });
    const [draft] = (await app.get(DraftsService).list(userId)).items;
    expect(draft.draft).toMatchObject({ kind: 'expense', input: { accountId: old, note: 'proposed' } });
    await app.get(DraftsService).approve(userId, draft.id, undefined);
    expect(await balancesOf(old)).toEqual([['EUR', '20.00'], ['PLN', '0.00'], ['USD', '13.32']]);
  });

  it('merges on: what was merged before follows', async () => {
    const before = await ledger();
    const merged = await accounts.merge(userId, old, bank, {});
    expect(merged.balances.map((b) => [b.commodityId, b.balance?.value])).toEqual([['EUR', '20.00'], ['PLN', '0.00'], ['USD', '113.32']]);
    expect(await ledger()).toEqual(before);
  });

  it('keeps one row per currency in use, in the database too', async () => {
    await expect(prisma.moneySubAccount.create({ data: { accountId: bank, commodityId: 'USD' } })).rejects.toThrow(/[Uu]nique/);
  });
});

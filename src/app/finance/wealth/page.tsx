import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { financeAccounts, financeSnapshotItems, financeSnapshots, userSettings } from "@/db/schema";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { CardHeader } from "@/components/FinanceHeadings";
import { FinanceMonthBar } from "@/components/FinanceMonthBar";
import { AllocationCharts } from "@/components/AllocationCharts";
import { CairnCard } from "@/components/FinanceDashboard";
import { OpenOnHash } from "@/components/OpenOnHash";
import { PrivacyScope } from "@/components/PrivacyBlur";
import { SnapshotForm, type SnapshotFormRow } from "@/components/SnapshotForm";
import { SnapshotCalendar, WealthSummary } from "@/components/WealthSummary";
import { NewSavingModal } from "@/components/NewSavingModal";
import { DepositsCard, type DepositRow } from "@/components/Deposits";
import { SnapshotHistoryImport } from "@/components/SnapshotHistoryImport";
import { WealthGrowth, type GrowthPoint } from "@/components/WealthGrowth";
import { EurRateForm } from "@/components/EurRateForm";
import { CurrencySwitch } from "@/components/CurrencySwitch";
import { moneyView } from "@/lib/moneyView";
import { canContribute, contributionOf, instalmentsBetween } from "@/lib/contributions";
import { depositTermsOf, isDepositType, summarizeDeposit } from "@/lib/deposits";
import { requireModule } from "@/lib/moduleSettings";
import { currentMonthKey, monthRangeISO, todayISO } from "@/lib/dates";
import { financeHref, formatMonthLabel, resolveMonth } from "@/lib/financeView";
import { CURRENCIES, formatDateShort, formatMoney, sumByCurrency, type CurrencyTotals } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function WealthPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const userId = await requireModule("finance");
  const selectedMonth = resolveMonth((await searchParams).month);
  const monthLabel = formatMonthLabel(selectedMonth);

  const [accounts, snapshots, allSnapshotRows, settings] = await Promise.all([
    db.select().from(financeAccounts).where(eq(financeAccounts.userId, userId)).orderBy(financeAccounts.id),
    db
      .select()
      .from(financeSnapshots)
      .where(eq(financeSnapshots.userId, userId))
      .orderBy(desc(financeSnapshots.month)),
    db
      .select({
        month: financeSnapshots.month,
        accountId: financeSnapshotItems.accountId,
        accountName: financeSnapshotItems.accountName,
        accountType: financeSnapshotItems.accountType,
        investedAmount: financeSnapshotItems.investedAmount,
        currentValue: financeSnapshotItems.currentValue,
        currency: financeSnapshotItems.currency,
      })
      .from(financeSnapshotItems)
      .innerJoin(financeSnapshots, eq(financeSnapshotItems.snapshotId, financeSnapshots.id))
      .where(eq(financeSnapshotItems.userId, userId))
      .orderBy(desc(financeSnapshots.month), financeSnapshotItems.sortOrder),
    db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) }),
  ]);
  const eurToInr = settings?.eurToInr ? Number(settings.eurToInr) : null;
  // Totals are shown in the ₹/€ switch's currency: with a saved rate, the other
  // currency is folded in. Without one they stay apart (and the split leaves EUR out).
  const view = await moneyView(userId);
  const shown = view.currency;
  const inINR = (totals: CurrencyTotals): CurrencyTotals =>
    !eurToInr
      ? totals
      : shown === "EUR"
        ? { INR: 0, EUR: totals.EUR + totals.INR / eurToInr }
        : { INR: totals.INR + totals.EUR * eurToInr, EUR: 0 };

  const selectedSnapshot = snapshots.find((snapshot) => snapshot.month === selectedMonth);
  const selectedRows = allSnapshotRows.filter((row) => row.month === selectedMonth);
  const selectedByAccount = new Map(selectedRows.map((row) => [row.accountId, row]));
  const latestByAccount = new Map<number, (typeof allSnapshotRows)[number]>();
  for (const row of allSnapshotRows) {
    if (!latestByAccount.has(row.accountId)) latestByAccount.set(row.accountId, row);
  }

  // Returns and the portfolio split use the latest snapshot on or before the
  // selected month, as the current month often has none yet.
  const asOfSnapshot = snapshots.find((snapshot) => snapshot.month <= selectedMonth) ?? null;
  const investmentRows = allSnapshotRows.filter(
    (row) => row.month === asOfSnapshot?.month && row.accountType !== "cash"
  );
  const returns = asOfSnapshot
    ? {
        invested: inINR(sumByCurrency(investmentRows, (r) => r.investedAmount, (r) => r.currency)),
        present: inINR(sumByCurrency(investmentRows, (r) => r.currentValue, (r) => r.currency)),
        date: asOfSnapshot.snapshotDate,
      }
    : null;
  // EUR holdings join the split at the saved rate; with no rate they are left out, and the label says so.
  const toInr = (row: { currency: string }) =>
    row.currency === shown ? 1 : !eurToInr ? null : row.currency === "EUR" ? eurToInr : 1 / eurToInr;
  const allocationRows = investmentRows
    .filter((row) => toInr(row) !== null)
    .map((row) => ({
      type: row.accountType,
      invested: Number(row.investedAmount) * toInr(row)!,
      present: Number(row.currentValue) * toInr(row)!,
    }));
  const eurLeftOut = !eurToInr && investmentRows.some((row) => row.currency === "EUR");

  // How net worth moved between the last two snapshots.
  const worthIn = (month: string) =>
    sumByCurrency(allSnapshotRows.filter((row) => row.month === month), (r) => r.currentValue, (r) => r.currency);
  const [latestSnapshot, previousSnapshot] = snapshots;
  let change = null;
  if (latestSnapshot && previousSnapshot) {
    const now = worthIn(latestSnapshot.month);
    const before = worthIn(previousSnapshot.month);
    change = {
      totals: inINR({ INR: now.INR - before.INR, EUR: now.EUR - before.EUR }),
      from: previousSnapshot.snapshotDate,
      to: latestSnapshot.snapshotDate,
    };
  }

  const today = todayISO();
  // Growth chart: every snapshot, everything included, per currency, oldest first.
  const growthSeries = CURRENCIES.map((currency) => ({
    currency,
    points: [...snapshots]
      .reverse()
      .map((snapshot): GrowthPoint => {
        const rows = allSnapshotRows.filter((row) => row.month === snapshot.month && row.currency === currency);
        return {
          month: snapshot.month,
          invested: rows.reduce((sum, row) => sum + Number(row.investedAmount), 0),
          present: rows.reduce((sum, row) => sum + Number(row.currentValue), 0),
        };
      })
      .filter((point) => point.present > 0 || point.invested > 0),
  }));

  // Matches what saving stores: today for the current month.
  const defaultSnapshotDate =
    selectedMonth === currentMonthKey() ? today : (selectedSnapshot?.snapshotDate ?? monthRangeISO(selectedMonth).end);

  // Deposits with terms: figures as of today, and an estimate to prefill the
  // snapshot with when that month has nothing saved for them yet.
  const depositRows: DepositRow[] = accounts.flatMap((a) => {
    if (!isDepositType(a.type)) return [];
    const terms = depositTermsOf(a);
    return [
      {
        id: a.id,
        name: a.name,
        type: a.type,
        currency: a.currency,
        terms,
        summary: terms ? summarizeDeposit(terms, today) : null,
      },
    ];
  });

  // Prefill for each saving in the snapshot form. Deposits with terms come from
  // the terms; monthly investments add the instalments due since the previous
  // snapshot to both figures; everything else carries the last values forward.
  const formRows = accounts.map((saving): SnapshotFormRow => {
    const saved = selectedByAccount.get(saving.id);
    const latest = latestByAccount.get(saving.id);
    const money = (value: number) => formatMoney(value, saving.currency);
    const terms = depositTermsOf(saving);
    const contribution = contributionOf(saving);
    let calculated: { invested: number; current: number; note: string } | null = null;

    if (terms) {
      const summary = summarizeDeposit(terms, defaultSnapshotDate);
      calculated = {
        invested: summary.deposited,
        current: summary.valueNow,
        note:
          terms.type === "rd"
            ? `${summary.instalmentsPaid} of ${summary.instalmentsTotal} instalments · ${terms.rate}% a year`
            : `${terms.rate}% a year`,
      };
    } else if (contribution) {
      // Rows are newest first, so this is the closest earlier month.
      const previous = allSnapshotRows.find((row) => row.accountId === saving.id && row.month < selectedMonth);
      const previousDate = snapshots.find((snapshot) => snapshot.month === previous?.month)?.snapshotDate ?? null;
      const count = instalmentsBetween(contribution, previousDate, defaultSnapshotDate);
      const added = count * contribution.amount;
      calculated = {
        invested: previous ? Number(previous.investedAmount) + added : added || Number(saving.balance),
        current: previous ? Number(previous.currentValue) + added : Number(saving.balance),
        note: previous
          ? count > 0
            ? `${money(added)} added since ${formatDateShort(previousDate!)}`
            : `No instalment since ${formatDateShort(previousDate!)}`
          : `${count} instalment${count === 1 ? "" : "s"} so far`,
      };
    }

    return {
      id: saving.id,
      name: saving.name,
      type: saving.type,
      balance: saving.balance,
      currency: saving.currency,
      invested: saved?.investedAmount ?? calculated?.invested.toFixed(2) ?? latest?.investedAmount ?? saving.balance,
      current: saved?.currentValue ?? calculated?.current.toFixed(2) ?? latest?.currentValue ?? saving.balance,
      note: calculated
        ? saved && Math.abs(Number(saved.investedAmount) - calculated.invested) >= 0.01
          ? `Calculated put in: ${money(calculated.invested)} (${calculated.note})`
          : calculated.note
        : null,
      automatic: terms !== null,
      termsHref: isDepositType(saving.type) ? `#deposit-${saving.id}` : undefined,
      canContribute: canContribute(saving.type),
      contributionAmount: contribution ? saving.contributionAmount : null,
      contributionStart: contribution ? saving.contributionStart : null,
    };
  });

  const hasGrowth = growthSeries.some(({ points }) => points.length > 0);
  const sections = [
    { href: "#overview", label: "Overview" },
    { href: "#portfolio", label: "Portfolio" },
    ...(depositRows.length > 0 ? [{ href: "#deposits", label: "Deposits" }] : []),
    { href: "#snapshot", label: "Update values" },
    { href: "#history", label: "History" },
  ];

  return (
    <PrivacyScope>
      <OpenOnHash />
      <Link
        href={financeHref(selectedMonth)}
        className="mb-3 inline-block text-xs font-bold uppercase tracking-wide text-blue hover:underline"
      >
        ← Finance
      </Link>
      <PageHeader
        title="Wealth"
        subtitle="Your savings and investments, from your monthly snapshots."
        action={
          <div className="flex flex-wrap items-start justify-end gap-2">
            <CurrencySwitch currency={shown} hasRate={eurToInr !== null} />
            <NewSavingModal />
          </div>
        }
      />

      <FinanceMonthBar
        month={selectedMonth}
        path="/finance/wealth"
        mobileAction={
          <a
            href="#snapshot"
            className="brut-border brut-shadow-sm rounded-md bg-green px-3 py-2 text-xs font-bold uppercase tracking-wide text-white"
          >
            Update ↓
          </a>
        }
      >
        {sections.map(({ href, label }) => (
          <a key={href} href={href} className="rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide hover:bg-yellow">
            {label}
          </a>
        ))}
      </FinanceMonthBar>

      <div className="space-y-6">
        <div id="overview" className="scroll-mt-48 md:scroll-mt-24">
          <WealthSummary
            totals={sumByCurrency(accounts, (a) => a.balance, (a) => a.currency)}
            eurToInr={eurToInr}
            shown={shown}
            rateEditor={<EurRateForm rate={eurToInr} />}
            change={change}
            returns={returns}
            monthLabel={monthLabel}
            savedOn={selectedSnapshot?.snapshotDate ?? null}
          />
        </div>

        <div className={hasGrowth ? "grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : undefined}>
          <CairnCard
            accounts={accounts.map((a) => ({ type: a.type, balance: Number(a.balance), currency: a.currency }))}
          />
          <WealthGrowth series={growthSeries} />
        </div>

        <div id="portfolio" className="scroll-mt-48 md:scroll-mt-24">
          {asOfSnapshot && allocationRows.length > 0 ? (
            <AllocationCharts
              rows={allocationRows}
              currency={shown}
              monthLabel={`${
                asOfSnapshot.month === selectedMonth ? monthLabel : `${formatMonthLabel(asOfSnapshot.month)} (latest)`
              }${eurLeftOut ? " · EUR savings left out until you add a € → ₹ rate" : ""}`}
            />
          ) : (
            <EmptyState>
              {eurLeftOut
                ? "Your savings are in EUR: add a € → ₹ rate above to see how your portfolio is split."
                : "Save a monthly snapshot to see how your portfolio is split."}
            </EmptyState>
          )}
        </div>

        {depositRows.length > 0 ? (
          <div id="deposits" className="scroll-mt-48 md:scroll-mt-24">
            <DepositsCard rows={depositRows} />
          </div>
        ) : null}

        <Card>
          <details id="snapshot" open={!selectedSnapshot} className="group/snap scroll-mt-48 md:scroll-mt-24">
            <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <CardHeader
                className=""
                title={selectedSnapshot ? `Edit ${monthLabel} values` : `Update values for ${monthLabel}`}
                description={
                  selectedSnapshot
                    ? "Change any figure and save again."
                    : "Deposits and monthly investments are already filled in."
                }
                action={
                  <span
                    aria-hidden
                    className="brut-border flex h-9 w-9 items-center justify-center rounded-md bg-surface text-xs font-bold transition-transform group-open/snap:rotate-180"
                  >
                    ▼
                  </span>
                }
              />
            </summary>
            {accounts.length === 0 ? (
              <div className="mt-5">
                <EmptyState>Add a saving with the button at the top first.</EmptyState>
              </div>
            ) : (
              <SnapshotForm
                key={selectedMonth}
                month={selectedMonth}
                monthLabel={monthLabel}
                date={defaultSnapshotDate}
                rows={formRows}
              />
            )}
          </details>
        </Card>

        <div id="history" className="scroll-mt-48 md:scroll-mt-24">
          <SnapshotCalendar
            saved={snapshots.map((s) => s.month)}
            selectedMonth={selectedMonth}
            currentMonth={currentMonthKey()}
            importer={
              <SnapshotHistoryImport
                savings={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
                existingMonths={snapshots.map((s) => s.month)}
              />
            }
          />
        </div>
      </div>
    </PrivacyScope>
  );
}

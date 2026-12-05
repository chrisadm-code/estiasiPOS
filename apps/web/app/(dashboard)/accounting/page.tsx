"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusNote, useStatusNote } from "@/components/ui/status-note";
import {
  useAccountingActions,
  useBranchOverview,
  useClosingPreview,
  useCashMovements,
  useClosings,
  useMonthlyClosings,
  useMonthlySnapshot,
  useYearlyClosings,
  useYearlySnapshot,
  usePhoneTills,
  useExpenses,
  useGst,
  useProfitLoss,
} from "@/hooks/use-accounting";
import { useBranch } from "@/hooks/use-branch";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { BalanceSheetTab, BankTab, BudgetsTab } from "@/components/accounting/finance-tabs";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const TABS = ["expenses", "cash close", "cash movements", "month close", "year close", "profit & loss", "balance sheet", "budgets", "bank", "gst", "branches"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL_KEY: Record<Tab, string> = {
  expenses: "crm.accounting.tab.expenses",
  "cash close": "crm.accounting.tab.cashClose",
  "cash movements": "crm.accounting.tab.cashMovements",
  "month close": "crm.accounting.tab.monthClose",
  "year close": "crm.accounting.tab.yearClose",
  "profit & loss": "crm.accounting.tab.profitLoss",
  "balance sheet": "crm.accounting.tab.balanceSheet",
  budgets: "crm.accounting.tab.budgets",
  bank: "crm.accounting.tab.bank",
  gst: "crm.accounting.tab.gst",
  branches: "crm.accounting.tab.branches",
};

function monthRange() {
  const now = new Date();
  return {
    from: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))),
    to: iso(now),
  };
}

function RangePicker({
  range,
  onChange,
}: {
  range: { from: string; to: string };
  onChange: (r: { from: string; to: string }) => void;
}) {
  return (
    <div className="flex gap-2">
      <Input type="date" className="w-40" value={range.from} onChange={(e) => onChange({ ...range, from: e.target.value })} />
      <Input type="date" className="w-40" value={range.to} onChange={(e) => onChange({ ...range, to: e.target.value })} />
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between py-1.5 text-sm", strong && "border-t border-border font-semibold")}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span>{value}</span>
    </div>
  );
}

function Expenses({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("crm.common.somethingWentWrong"));
  const [range, setRange] = useState(monthRange);
  const { data, isLoading } = useExpenses(branchId, range.from, range.to);
  const { addExpense, deleteExpense } = useAccountingActions(branchId);
  const [f, setF] = useState({ spentOn: iso(new Date()), category: "", amount: "", note: "", paidFromCash: false });
  const total = data?.reduce((s, e) => s + Number(e.amount), 0) ?? 0;
  const { note: status, show, clear } = useStatusNote();

  const submit = (e?: { preventDefault: () => void }) => {
    e?.preventDefault();
    const amount = Number(f.amount);
    if (!f.category.trim() || !(amount > 0)) return show("error", t("crm.accounting.expenses.missingFields"));
    addExpense.mutate(
      { spentOn: f.spentOn, category: f.category.trim(), amount, note: f.note || undefined, paidFromCash: f.paidFromCash },
      {
        onSuccess: () => {
          show("success", t("crm.accounting.expenses.added", { amount: formatCurrency(amount) }));
          setF({ ...f, category: "", amount: "", note: "" });
        },
        onError: (e) => show("error", errMsg(e)),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:grid-cols-2 lg:grid-cols-5">
        <Input aria-label={t("crm.accounting.expenses.dateAria")} type="date" value={f.spentOn} onChange={(e) => setF({ ...f, spentOn: e.target.value })} />
        <Input aria-label={t("crm.accounting.expenses.categoryAria")} placeholder={t("crm.accounting.expenses.categoryPlaceholder")} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
        <Input aria-label={t("crm.accounting.expenses.amountAria")} placeholder={t("crm.accounting.expenses.amountPlaceholder")} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <Input aria-label={t("crm.accounting.expenses.noteAria")} placeholder={t("crm.accounting.expenses.notePlaceholder")} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.paidFromCash} onChange={(e) => setF({ ...f, paidFromCash: e.target.checked })} />
          {t("crm.accounting.expenses.paidFromTill")}
        </label>
        <div className="sm:col-span-2 lg:col-span-5">
          <Button type="submit" disabled={addExpense.isPending}>{t("crm.accounting.expenses.add")}</Button>
        </div>
        <div className="sm:col-span-2 lg:col-span-5"><StatusNote note={status} onClear={clear} /></div>
      </form>
      <RangePicker range={range} onChange={setRange} />
      <Card className="flex flex-col divide-y divide-border p-2">
        {isLoading ? (
          <Skeleton className="m-4 h-12" />
        ) : data && data.length > 0 ? (
          <>
            {data.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span>
                  <span className="font-medium text-foreground">{e.category}</span>
                  <span className="text-muted-foreground"> · {e.spentOn.slice(0, 10)}{e.note && ` · ${e.note}`}{e.paidFromCash && ` · ${t("crm.accounting.expenses.till")}`}</span>
                </span>
                <span className="flex items-center gap-3">
                  {formatCurrency(e.amount)}
                  <Button size="sm" variant="outline" onClick={() => deleteExpense.mutate(e.id, { onError: (err) => toast.error(errMsg(err)) })}>
                    {t("crm.common.delete")}
                  </Button>
                </span>
              </div>
            ))}
            <div className="flex justify-between px-4 py-2.5 text-sm font-semibold">
              <span>{t("crm.common.total")}</span>
              <span>{formatCurrency(total)}</span>
            </div>
          </>
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("crm.accounting.expenses.empty")}</p>
        )}
      </Card>
    </div>
  );
}

function CashMovements({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("crm.common.somethingWentWrong"));
  const [range, setRange] = useState(monthRange);
  const { data, isLoading } = useCashMovements(branchId, range.from, range.to);
  const { addCashMovement } = useAccountingActions(branchId);
  const [f, setF] = useState({
    occurredOn: iso(new Date()),
    direction: "OUT" as "IN" | "OUT",
    amount: "",
    reason: "",
    note: "",
  });
  const { note: status, show, clear } = useStatusNote();

  const submit = (e?: { preventDefault: () => void }) => {
    e?.preventDefault();
    const amount = Number(f.amount);
    if (!f.reason.trim() || !Number.isFinite(amount) || amount <= 0) return;
    addCashMovement.mutate(
      {
        occurredOn: f.occurredOn,
        direction: f.direction,
        amount,
        reason: f.reason.trim(),
        note: f.note || undefined,
      },
      {
        onSuccess: () => {
          show("success", t("crm.accounting.cm.added"));
          setF((s) => ({ ...s, amount: "", reason: "", note: "" }));
        },
        onError: (e) => show("error", errMsg(e)),
      },
    );
  };

  const closedDayError =
    addCashMovement.error instanceof ApiError &&
    /closed/i.test(addCashMovement.error.message)
      ? t("crm.accounting.cm.closedDayError")
      : null;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <div>
          <h2 className="text-sm font-semibold">{t("crm.accounting.cm.title")}</h2>
          <p className="text-xs text-muted-foreground">{t("crm.accounting.cm.subtitle")}</p>
        </div>
        <form className="flex flex-col gap-3" onSubmit={submit}>
          <div className="flex flex-wrap items-center gap-3">
            <Input type="date" className="w-40" value={f.occurredOn} onChange={(e) => setF((s) => ({ ...s, occurredOn: e.target.value }))} aria-label={t("crm.accounting.cm.date")} />
            <div className="flex overflow-hidden rounded-md border border-border">
              <button
                type="button"
                onClick={() => setF((s) => ({ ...s, direction: "IN" }))}
                className={cn("px-3 py-1.5 text-xs", f.direction === "IN" ? "bg-success text-primary-foreground" : "text-muted-foreground hover:bg-secondary")}
              >
                {t("crm.accounting.cm.directionIn")}
              </button>
              <button
                type="button"
                onClick={() => setF((s) => ({ ...s, direction: "OUT" }))}
                className={cn("px-3 py-1.5 text-xs", f.direction === "OUT" ? "bg-destructive text-primary-foreground" : "text-muted-foreground hover:bg-secondary")}
              >
                {t("crm.accounting.cm.directionOut")}
              </button>
            </div>
            <Input className="w-32" inputMode="decimal" placeholder={t("crm.accounting.cm.amountPlaceholder")} value={f.amount} onChange={(e) => setF((s) => ({ ...s, amount: e.target.value }))} />
          </div>
          <Input placeholder={t("crm.accounting.cm.reasonPlaceholder")} value={f.reason} onChange={(e) => setF((s) => ({ ...s, reason: e.target.value }))} />
          <Input placeholder={t("crm.accounting.cm.notePlaceholder")} value={f.note} onChange={(e) => setF((s) => ({ ...s, note: e.target.value }))} />
          {closedDayError && <p className="text-sm text-destructive">{closedDayError}</p>}
          <div>
            <Button type="submit" disabled={addCashMovement.isPending}>
              {t("crm.accounting.cm.add")}
            </Button>
          </div>
        </form>
        <StatusNote note={status} onClear={clear} />
      </Card>
      <Card className="overflow-x-auto p-2">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : data && data.length > 0 ? (
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">{t("crm.accounting.cm.colDay")}</th>
                <th className="px-3 py-2 font-medium">{t("crm.accounting.cm.colReason")}</th>
                <th className="px-3 py-2 font-medium">{t("crm.accounting.cm.colDirection")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("crm.accounting.cm.colAmount")}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((m) => (
                <tr key={m.id} className="border-t border-border">
                  <td className="px-3 py-2 tabular-nums">{m.occurredOn?.slice(0, 10)}</td>
                  <td className="px-3 py-2">
                    {m.reason}
                    {m.note ? <span className="ml-2 text-xs text-muted-foreground">{m.note}</span> : null}
                  </td>
                  <td className={cn("px-3 py-2 text-xs", m.direction === "IN" ? "text-success" : "text-destructive")}>
                    {m.direction === "IN" ? t("crm.accounting.cm.directionIn") : t("crm.accounting.cm.directionOut")}
                  </td>
                  <td className={cn("px-3 py-2 text-right tabular-nums", m.direction === "OUT" && "text-destructive")}>
                    {m.direction === "IN" ? "+" : "−"} {formatCurrency(m.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("crm.accounting.cm.empty")}</p>
        )}
      </Card>
    </div>
  );
}

function CashClose({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("crm.common.somethingWentWrong"));
  const [date, setDate] = useState(() => iso(new Date()));
  const [floor, setFloor] = useState("0");
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const { data: preview } = useClosingPreview(branchId, date, Number(floor) || 0);
  const { data: closings } = useClosings(branchId);
  const { data: phoneTills } = usePhoneTills(branchId);
  const { closeDay } = useAccountingActions(branchId);
  const { note: status, show, clear } = useStatusNote();
  const variance = preview && counted !== "" ? Number(counted) - preview.expectedCash : null;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap gap-3">
          <Input type="date" className="w-40" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input className="w-40" inputMode="decimal" placeholder={t("crm.accounting.close.openingFloatPlaceholder")} value={floor} onChange={(e) => setFloor(e.target.value)} />
        </div>
        {preview && (
          <div>
            <Row label={t("crm.accounting.close.openingFloat")} value={formatCurrency(preview.openingFloat)} />
            <Row label={t("crm.accounting.close.cashSales")} value={formatCurrency(preview.cashSales)} />
            <Row label={t("crm.accounting.close.cashExpenses")} value={`− ${formatCurrency(preview.cashExpenses)}`} />
            <Row strong label={t("crm.accounting.close.expectedTill")} value={formatCurrency(preview.expectedCash)} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Input className="w-40" inputMode="decimal" placeholder={t("crm.accounting.close.countedCash")} value={counted} onChange={(e) => setCounted(e.target.value)} />
          {variance != null && (
            <span className={cn("text-sm", variance === 0 ? "text-success" : "text-destructive")}>
              {variance === 0
                ? t("crm.accounting.close.balanced")
                : variance > 0
                  ? t("crm.accounting.close.over", { amount: formatCurrency(Math.abs(variance)) })
                  : t("crm.accounting.close.short", { amount: formatCurrency(Math.abs(variance)) })}
            </span>
          )}
        </div>
        <Input placeholder={t("crm.accounting.close.notePlaceholder")} value={note} onChange={(e) => setNote(e.target.value)} />
        <div>
          <Button
            disabled={counted === "" || closeDay.isPending}
            onClick={() =>
              closeDay.mutate(
                { businessDate: date, openingFloat: Number(floor) || 0, countedCash: Number(counted), note: note || undefined },
                { onSuccess: () => { show("success", t("crm.accounting.close.closed", { date })); setCounted(""); setNote(""); }, onError: (e) => show("error", errMsg(e)) },
              )
            }
          >
            {t("crm.accounting.close.closeDay")}
          </Button>
        </div>
        <StatusNote note={status} onClear={clear} />
      </Card>
      <Card className="flex flex-col divide-y divide-border p-2">
        {closings && closings.length > 0 ? (
          closings.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span>{c.businessDate.slice(0, 10)}</span>
              <span className="text-muted-foreground">
                {t("crm.accounting.close.rowExpected", { amount: formatCurrency(c.expectedCash) })} ·{" "}
                {t("crm.accounting.close.rowCounted", { amount: formatCurrency(c.countedCash) })} ·{" "}
                {t("crm.accounting.close.rowVariance", { amount: formatCurrency(c.variance) })}
              </span>
              {c.fiscal && (
                <span
                  title={c.fiscal.error ?? undefined}
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs",
                    c.fiscal.status === "SUBMITTED" && "bg-success/15 text-success",
                    c.fiscal.status === "PENDING" && "bg-secondary text-muted-foreground",
                    (c.fiscal.status === "FAILED" || c.fiscal.status === "CANCELLED") && "bg-destructive/15 text-destructive",
                  )}
                >
                  {t(`crm.accounting.close.fiscal.${c.fiscal.status.toLowerCase()}`)}
                </span>
              )}
            </div>
          ))
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("crm.accounting.close.empty")}</p>
        )}
      </Card>
      {phoneTills && phoneTills.length > 0 && (
        <section aria-labelledby="phone-tills" className="flex flex-col gap-2">
          <h2 id="phone-tills" className="text-sm font-semibold">{t("crm.accounting.close.phoneTills")}</h2>
          <p className="text-xs text-muted-foreground">{t("crm.accounting.close.phoneHint")}</p>
          <Card className="overflow-x-auto p-2">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">{t("crm.accounting.close.colDay")}</th>
                  <th className="px-3 py-2 font-medium">{t("crm.accounting.close.colPhone")}</th>
                  <th className="px-3 py-2 font-medium">{t("crm.accounting.close.colCountedBy")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("crm.accounting.close.colExpected")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("crm.accounting.close.colCounted")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("crm.accounting.close.colDifference")}</th>
                </tr>
              </thead>
              <tbody>
                                {phoneTills.map((row) => (
                  <tr key={row.id} className="border-t border-border">
                    <td className="px-3 py-2 tabular-nums">{row.businessDate}</td>
                    <td className="px-3 py-2">{row.deviceName}</td>
                    <td className="px-3 py-2">{row.closedByName ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.expectedCash)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(row.countedCash)}</td>
                    <td className={cn("px-3 py-2 text-right tabular-nums", row.variance === 0 ? "text-success" : "text-destructive")}>
                      {row.variance === 0
                        ? t("crm.accounting.close.matches")
                        : row.variance > 0
                          ? t("crm.accounting.close.overAmount", { amount: formatCurrency(Math.abs(row.variance)) })
                          : t("crm.accounting.close.shortAmount", { amount: formatCurrency(Math.abs(row.variance)) })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      )}
    </div>
  );
}

function MonthCloseTab({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("crm.common.somethingWentWrong"));
  const thisMonth = iso(new Date()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [note, setNote] = useState("");
  const { data: closings } = useMonthlyClosings(branchId);
  const { data: snap } = useMonthlySnapshot(branchId, closings?.some((c) => c.month === month) ? month : null);
  const { closeMonth } = useAccountingActions(branchId);
  const { note: status, show, clear } = useStatusNote();
  const closed = closings?.some((c) => c.month === month) ?? false;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input type="month" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
          {closed ? (
            <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-xs text-success">{t("crm.accounting.month.closed")}</span>
          ) : (
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">{t("crm.accounting.month.open")}</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("crm.accounting.month.hint")}</p>
        {!closed && (
          <>
            <Input placeholder={t("crm.accounting.month.notePlaceholder")} value={note} onChange={(e) => setNote(e.target.value)} />
            <div>
              <Button
                disabled={closeMonth.isPending}
                onClick={() =>
                  closeMonth.mutate(
                    { month, note: note || undefined },
                    { onSuccess: () => { show("success", t("crm.accounting.month.closedMsg", { month })); setNote(""); }, onError: (e) => show("error", errMsg(e)) },
                  )
                }
              >
                {t("crm.accounting.month.closeMonth")}
              </Button>
            </div>
          </>
        )}
        <StatusNote note={status} onClear={clear} />
      </Card>
      {snap && (
        <Card className="p-4">
          <Row label={t("crm.accounting.pl.collected", { count: snap.orders })} value={formatCurrency(snap.grossCollected)} />
          <Row label={t("crm.accounting.pl.taxCollected")} value={`− ${formatCurrency(snap.taxCollected)}`} />
          <Row label={t("crm.accounting.pl.refunds")} value={`− ${formatCurrency(snap.refunds)}`} />
          <Row strong label={t("crm.accounting.pl.netSales")} value={formatCurrency(snap.netSales)} />
          {snap.expenses.map((e) => (
            <Row key={e.category} label={e.category} value={`− ${formatCurrency(e.amount)}`} />
          ))}
          <Row label={t("crm.accounting.pl.payroll")} value={`− ${formatCurrency(snap.payrollCost)}`} />
          <Row strong label={t("crm.accounting.pl.netProfit")} value={formatCurrency(snap.netProfit)} />
          <Row label={t("crm.accounting.month.cashSales")} value={formatCurrency(snap.cashSales)} />
          <Row label={t("crm.accounting.month.cashMovements")} value={formatCurrency(snap.cashMovements)} />
        </Card>
      )}
      <Card className="flex flex-col divide-y divide-border p-2">
        {closings && closings.length > 0 ? (
          closings.map((c) => (
            <button key={c.id} type="button" onClick={() => setMonth(c.month)} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-secondary/50">
              <span>{c.month}</span>
              <span className="text-muted-foreground">
                {t("crm.accounting.month.rowNetSales", { amount: formatCurrency(c.netSales) })} ·{" "}
                {t("crm.accounting.month.rowProfit", { amount: formatCurrency(c.netProfit) })}
              </span>
            </button>
          ))
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("crm.accounting.month.empty")}</p>
        )}
      </Card>
    </div>
  );
}

function YearCloseTab({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("crm.common.somethingWentWrong"));
  const thisYear = iso(new Date()).slice(0, 4);
  const [year, setYear] = useState(thisYear);
  const [note, setNote] = useState("");
  const { data: closings } = useYearlyClosings(branchId);
  const { data: snap } = useYearlySnapshot(branchId, closings?.some((c) => c.year === year) ? year : null);
  const { closeYear } = useAccountingActions(branchId);
  const { note: status, show, clear } = useStatusNote();
  const closed = closings?.some((c) => c.year === year) ?? false;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input type="number" min={2000} max={2999} className="w-32" value={year} onChange={(e) => setYear(e.target.value)} />
          {closed ? (
            <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-xs text-success">{t("crm.accounting.year.closed")}</span>
          ) : (
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">{t("crm.accounting.year.open")}</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("crm.accounting.year.hint")}</p>
        {!closed && (
          <>
            <Input placeholder={t("crm.accounting.month.notePlaceholder")} value={note} onChange={(e) => setNote(e.target.value)} />
            <div>
              <Button
                disabled={closeYear.isPending}
                onClick={() =>
                  closeYear.mutate(
                    { year, note: note || undefined },
                    { onSuccess: () => { show("success", t("crm.accounting.year.closedMsg", { year })); setNote(""); }, onError: (e) => show("error", errMsg(e)) },
                  )
                }
              >
                {t("crm.accounting.year.closeYear")}
              </Button>
            </div>
          </>
        )}
        <StatusNote note={status} onClear={clear} />
      </Card>
      {snap && (
        <Card className="p-4">
          <Row label={t("crm.accounting.year.window", { from: snap.windowFrom.slice(0, 10), to: snap.windowTo.slice(0, 10) })} value="" />
          <Row label={t("crm.accounting.pl.collected", { count: snap.orders })} value={formatCurrency(snap.grossCollected)} />
          <Row label={t("crm.accounting.pl.taxCollected")} value={`− ${formatCurrency(snap.taxCollected)}`} />
          <Row label={t("crm.accounting.pl.refunds")} value={`− ${formatCurrency(snap.refunds)}`} />
          <Row strong label={t("crm.accounting.pl.netSales")} value={formatCurrency(snap.netSales)} />
          {snap.expenses.map((e) => (
            <Row key={e.category} label={e.category} value={`− ${formatCurrency(e.amount)}`} />
          ))}
          <Row label={t("crm.accounting.pl.payroll")} value={`− ${formatCurrency(snap.payrollCost)}`} />
          <Row strong label={t("crm.accounting.pl.netProfit")} value={formatCurrency(snap.netProfit)} />
        </Card>
      )}
      <Card className="flex flex-col divide-y divide-border p-2">
        {closings && closings.length > 0 ? (
          closings.map((c) => (
            <button key={c.id} type="button" onClick={() => setYear(c.year)} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-secondary/50">
              <span>{c.year}</span>
              <span className="text-muted-foreground">
                {t("crm.accounting.month.rowNetSales", { amount: formatCurrency(c.netSales) })} ·{" "}
                {t("crm.accounting.month.rowProfit", { amount: formatCurrency(c.netProfit) })}
              </span>
            </button>
          ))
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("crm.accounting.year.empty")}</p>
        )}
      </Card>
    </div>
  );
}

function ProfitLossTab({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const [range, setRange] = useState(monthRange);
  const { data } = useProfitLoss(branchId, range.from, range.to);
  return (
    <div className="flex flex-col gap-4">
      <RangePicker range={range} onChange={setRange} />
      <Card className="p-4">
        {data ? (
          <div>
            <Row label={t("crm.accounting.pl.collected", { count: data.orders })} value={formatCurrency(data.grossCollected)} />
            <Row label={t("crm.accounting.pl.taxCollected")} value={`− ${formatCurrency(data.taxCollected)}`} />
            <Row label={t("crm.accounting.pl.refunds")} value={`− ${formatCurrency(data.refunds)}`} />
            <Row strong label={t("crm.accounting.pl.netSales")} value={formatCurrency(data.netSales)} />
            {data.expenses.map((e) => (
              <Row key={e.category} label={e.category} value={`− ${formatCurrency(e.amount)}`} />
            ))}
            <Row label={t("crm.accounting.pl.payroll")} value={`− ${formatCurrency(data.payrollCost)}`} />
            <Row strong label={t("crm.accounting.pl.netProfit")} value={formatCurrency(data.netProfit)} />
          </div>
        ) : (
          <Skeleton className="h-32" />
        )}
      </Card>
    </div>
  );
}

function GstTab({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const [range, setRange] = useState(monthRange);
  const { data } = useGst(branchId, range.from, range.to);
  return (
    <div className="flex flex-col gap-4">
      <RangePicker range={range} onChange={setRange} />
      <Card className="overflow-x-auto p-4">
        {data ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-1">{t("crm.accounting.gst.colRate")}</th><th>{t("crm.accounting.gst.colTaxable")}</th><th>{t("crm.accounting.gst.colTax")}</th><th className="text-right">{t("crm.accounting.gst.colTotal")}</th></tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.ratePercent} className="border-t border-border">
                  <td className="py-1.5">{r.ratePercent}%</td>
                  <td>{formatCurrency(r.taxableValue)}</td>
                  <td>{formatCurrency(r.tax)}</td>
                  <td className="text-right">{formatCurrency(r.total)}</td>
                </tr>
              ))}
              <tr className="border-t border-border font-semibold">
                <td className="py-1.5">{t("crm.common.total")}</td>
                <td>{formatCurrency(data.totalTaxable)}</td>
                <td>{formatCurrency(data.totalTax)}</td>
                <td className="text-right">{formatCurrency(data.totalTaxable + data.totalTax)}</td>
              </tr>
            </tbody>
          </table>
        ) : (
          <Skeleton className="h-24" />
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          {t("crm.accounting.gst.hint")}
        </p>
      </Card>
    </div>
  );
}

function BranchesTab() {
  const { t } = useI18n();
  const [range, setRange] = useState(monthRange);
  const { data } = useBranchOverview(range.from, range.to);
  return (
    <div className="flex flex-col gap-4">
      <RangePicker range={range} onChange={setRange} />
      <Card className="overflow-x-auto p-4">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr><th className="py-1">{t("crm.accounting.branches.colBranch")}</th><th>{t("crm.accounting.branches.colOrders")}</th><th>{t("crm.accounting.branches.colSales")}</th><th>{t("crm.accounting.branches.colOpen")}</th><th>{t("crm.accounting.branches.colLowStock")}</th><th className="text-right">{t("crm.accounting.branches.colInventoryValue")}</th></tr>
          </thead>
          <tbody>
            {data?.map((b) => (
              <tr key={b.branchId} className="border-t border-border">
                <td className="py-1.5">{b.name}</td>
                <td>{b.orders}</td>
                <td>{formatCurrency(b.sales)}</td>
                <td>{b.openOrders}</td>
                <td>{b.lowStockItems}</td>
                <td className="text-right">{formatCurrency(b.inventoryValue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export default function AccountingPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const [tab, setTab] = useState<Tab>("expenses");
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("crm.accounting.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("crm.accounting.subtitle")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {TABS.map((tabKey) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => setTab(tabKey)}
            className={cn(
              "rounded-full border px-3.5 py-1 text-xs capitalize transition-colors",
              tab === tabKey ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-secondary",
            )}
          >
            {t(TAB_LABEL_KEY[tabKey])}
          </button>
        ))}
      </div>
      {tab === "expenses" && <Expenses branchId={branchId} />}
      {tab === "cash close" && <CashClose branchId={branchId} />}
      {tab === "cash movements" && <CashMovements branchId={branchId} />}
      {tab === "month close" && <MonthCloseTab branchId={branchId} />}
      {tab === "year close" && <YearCloseTab branchId={branchId} />}
      {tab === "profit & loss" && <ProfitLossTab branchId={branchId} />}
      {tab === "balance sheet" && <BalanceSheetTab branchId={branchId} />}
      {tab === "budgets" && <BudgetsTab branchId={branchId} />}
      {tab === "bank" && <BankTab branchId={branchId} />}
      {tab === "gst" && <GstTab branchId={branchId} />}
      {tab === "branches" && <BranchesTab />}
    </div>
  );
}

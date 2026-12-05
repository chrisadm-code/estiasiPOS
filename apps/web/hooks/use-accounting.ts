"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface ExpenseRow {
  id: string;
  spentOn: string;
  category: string;
  amount: string;
  note: string | null;
  paidFromCash: boolean;
}
export interface ClosingPreview {
  businessDate: string;
  openingFloat: number;
  cashSales: number;
  cashExpenses: number;
  cashMovements: number;
  expectedCash: number;
}
export interface CashMovementRow {
  id: string;
  occurredOn: string;
  direction: "IN" | "OUT";
  amount: string;
  reason: string;
  note: string | null;
  createdAt: string;
}
export interface ClosingRow {
  id: string;
  businessDate: string;
  expectedCash: string;
  countedCash: string;
  variance: string;
  note: string | null;
  // State of the fiskaltrust daily-closing receipt queued with this count.
  // null = no fiscal integration (Greece off) when the day was closed.
  fiscal: {
    status: "PENDING" | "SUBMITTED" | "FAILED" | "CANCELLED";
    receiptNumber: number | null;
    error: string | null;
  } | null;
}
export interface ProfitLoss {
  orders: number;
  grossCollected: number;
  taxCollected: number;
  refunds: number;
  netSales: number;
  expenses: { category: string; amount: number }[];
  totalExpenses: number;
  payrollCost: number;
  netProfit: number;
}
export interface GstReport {
  orders: number;
  rows: { ratePercent: number; taxableValue: number; tax: number; total: number }[];
  totalTaxable: number;
  totalTax: number;
}
export interface BranchRow {
  branchId: string;
  name: string;
  orders: number;
  sales: number;
  openOrders: number;
  lowStockItems: number;
  inventoryValue: number;
}

export interface MonthlyClosingRow {
  id: string;
  month: string;
  orders: number;
  netSales: string;
  netProfit: string;
  cashSales: string;
  cashMovements: string;
  closedAt: string;
  note: string | null;
}

export interface MonthlySnapshot {
  month: string;
  closedAt: string;
  note: string | null;
  orders: number;
  grossCollected: number;
  taxCollected: number;
  refunds: number;
  netSales: number;
  expenses: { category: string; amount: number }[];
  totalExpenses: number;
  payrollCost: number;
  netProfit: number;
  cashSales: number;
  cashMovements: number;
}

const q = (b: string | null) => `branchId=${b}`;

export function useExpenses(branchId: string | null, from: string, to: string) {
  return useQuery({
    queryKey: ["acct", "expenses", branchId, from, to],
    queryFn: () => api.get<ExpenseRow[]>(`/accounting/expenses?${q(branchId)}&from=${from}&to=${to}`),
    enabled: !!branchId,
  });
}
export function useClosingPreview(branchId: string | null, date: string, openingFloat: number) {
  return useQuery({
    queryKey: ["acct", "preview", branchId, date, openingFloat],
    queryFn: () =>
      api.get<ClosingPreview>(`/accounting/closing/preview?${q(branchId)}&date=${date}&openingFloat=${openingFloat}`),
    enabled: !!branchId,
  });
}
export function useClosings(branchId: string | null) {
  return useQuery({
    queryKey: ["acct", "closings", branchId],
    queryFn: () => api.get<ClosingRow[]>(`/accounting/closing?${q(branchId)}`),
    enabled: !!branchId,
  });
}
export interface PhoneTillRow {
  id: string;
  deviceName: string;
  businessDate: string;
  expectedCash: number;
  countedCash: number;
  variance: number;
  netSales: number;
  closedByName: string | null;
  closedAt: string;
}
/** Each phone's own day-end cash count (phone app, standalone mode). */
export function usePhoneTills(branchId: string | null) {
  return useQuery({
    queryKey: ["acct", "phone-tills", branchId],
    queryFn: () => api.get<PhoneTillRow[]>(`/mobile/standalone/till-closings?${q(branchId)}`),
    enabled: !!branchId,
  });
}
export function useProfitLoss(branchId: string | null, from: string, to: string) {
  return useQuery({
    queryKey: ["acct", "pnl", branchId, from, to],
    queryFn: () => api.get<ProfitLoss>(`/accounting/profit-loss?${q(branchId)}&from=${from}&to=${to}`),
    enabled: !!branchId,
  });
}
export function useGst(branchId: string | null, from: string, to: string) {
  return useQuery({
    queryKey: ["acct", "gst", branchId, from, to],
    queryFn: () => api.get<GstReport>(`/accounting/gst?${q(branchId)}&from=${from}&to=${to}`),
    enabled: !!branchId,
  });
}
export function useBranchOverview(from: string, to: string) {
  return useQuery({
    queryKey: ["acct", "branches", from, to],
    queryFn: () => api.get<BranchRow[]>(`/accounting/branches?from=${from}&to=${to}`),
  });
}

export function useCashMovements(branchId: string | null, from: string, to: string) {
  return useQuery({
    queryKey: ["acct", "cash-movements", branchId, from, to],
    queryFn: () =>
      api.get<CashMovementRow[]>(
        `/accounting/cash-movements?${q(branchId)}&from=${from}&to=${to}`,
      ),
  });
}

export interface YearlyClosingRow {
  id: string;
  year: string;
  orders: number;
  netSales: string;
  netProfit: string;
  closedAt: string;
  windowFrom: string;
  windowTo: string;
  note: string | null;
}

export interface YearlySnapshot {
  year: string;
  windowFrom: string;
  windowTo: string;
  closedAt: string;
  note: string | null;
  orders: number;
  grossCollected: number;
  taxCollected: number;
  refunds: number;
  netSales: number;
  expenses: { category: string; amount: number }[];
  totalExpenses: number;
  payrollCost: number;
  netProfit: number;
  cashSales: number;
  cashMovements: number;
}

export function useMonthlyClosings(branchId: string | null) {
  return useQuery({
    queryKey: ["acct", "monthly", branchId],
    queryFn: () => api.get<MonthlyClosingRow[]>(`/accounting/monthly-closing?${q(branchId)}`),
    enabled: !!branchId,
  });
}

export function useMonthlySnapshot(branchId: string | null, month: string | null) {
  return useQuery({
    queryKey: ["acct", "monthly-snap", branchId, month],
    queryFn: () => api.get<MonthlySnapshot>(`/accounting/monthly-closing/snapshot?${q(branchId)}&month=${month}`),
    enabled: !!branchId && !!month,
  });
}

export function useYearlyClosings(branchId: string | null) {
  return useQuery({
    queryKey: ["acct", "yearly", branchId],
    queryFn: () => api.get<YearlyClosingRow[]>(`/accounting/yearly-closing?${q(branchId)}`),
    enabled: !!branchId,
  });
}

export function useYearlySnapshot(branchId: string | null, year: string | null) {
  return useQuery({
    queryKey: ["acct", "yearly-snap", branchId, year],
    queryFn: () => api.get<YearlySnapshot>(`/accounting/yearly-closing/snapshot?${q(branchId)}&year=${year}`),
    enabled: !!branchId && !!year,
  });
}

export function useAccountingActions(branchId: string | null) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["acct"] });
  return {
    addExpense: useMutation({
      mutationFn: (dto: { spentOn: string; category: string; amount: number; note?: string; paidFromCash: boolean }) =>
        api.post(`/accounting/expenses?${q(branchId)}`, dto),
      onSuccess: done,
    }),
    deleteExpense: useMutation({
      mutationFn: (id: string) => api.delete(`/accounting/expenses/${id}?${q(branchId)}`),
      onSuccess: done,
    }),
    addCashMovement: useMutation({
      mutationFn: (dto: { occurredOn: string; direction: "IN" | "OUT"; amount: number; reason: string; note?: string; clientRequestId?: string }) =>
        api.post(`/accounting/cash-movements?${q(branchId)}`, dto),
      onSuccess: done,
    }),
    closeDay: useMutation({
      mutationFn: (dto: { businessDate: string; openingFloat: number; countedCash: number; note?: string }) =>
        api.post(`/accounting/closing?${q(branchId)}`, dto),
      onSuccess: done,
    }),
    closeMonth: useMutation({
      mutationFn: (dto: { month: string; note?: string }) =>
        api.post(`/accounting/monthly-closing?${q(branchId)}`, dto),
      onSuccess: done,
    }),
    closeYear: useMutation({
      mutationFn: (dto: { year: string; note?: string }) =>
        api.post(`/accounting/yearly-closing?${q(branchId)}`, dto),
      onSuccess: done,
    }),
  };
}

import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const expenseSchema = z.object({
  spentOn: isoDate,
  category: z.string().trim().min(1).max(60),
  amount: z.coerce.number().positive(),
  note: z.string().max(300).optional(),
  paidFromCash: z.boolean().default(false),
});
export type ExpenseDto = z.infer<typeof expenseSchema>;

export const cashClosingSchema = z.object({
  businessDate: isoDate,
  openingFloat: z.coerce.number().min(0).default(0),
  countedCash: z.coerce.number().min(0),
  note: z.string().max(300).optional(),
});
export type CashClosingDto = z.infer<typeof cashClosingSchema>;

// Cash moved without a sale (float top-up, cash to safe/bank, owner withdrawal,
// tips taken out). Sign comes from direction, not from the amount itself.
export const cashMovementSchema = z.object({
  occurredOn: isoDate,
  direction: z.enum(["IN", "OUT"]),
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(1).max(60),
  note: z.string().max(300).optional(),
  // Offline idempotency: a re-sent event never books the movement twice.
  clientRequestId: z.string().min(8).max(100).optional(),
});
export type CashMovementDto = z.infer<typeof cashMovementSchema>;

// The monthly close locks a calendar month: expenses, cash movements and
// refunds booked into it are refused afterwards, and the stored snapshot keeps
// the month's figures identical even when rows underneath are corrected later.
export const monthlyClosingSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM"),
  note: z.string().max(300).optional(),
});
export type MonthlyClosingDto = z.infer<typeof monthlyClosingSchema>;

// The yearly close locks a fiscal year (Restaurant.fiscalYearStartMonth picks
// the boundary, e.g. April-to-March): every month of the window must already
// be closed, then the frozen snapshot is stored and the year can no longer
// change underneath itself.
export const yearlyClosingSchema = z.object({
  year: z.string().regex(/^\d{4}$/, "Use YYYY"),
  note: z.string().max(300).optional(),
});
export type YearlyClosingDto = z.infer<typeof yearlyClosingSchema>;

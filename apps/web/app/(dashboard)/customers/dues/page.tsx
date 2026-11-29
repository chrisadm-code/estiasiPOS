"use client";

import { ArrowLeft, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PayDueDialog } from "@/components/customers/pay-due-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { QueryError } from "@/components/ui/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranch } from "@/hooks/use-branch";
import { useDues, type DueRow, type DuesStatus } from "@/hooks/use-dues";
import { useDisplaySettings } from "@/hooks/use-settings";
import { buildReminderLink } from "@/lib/dues";
import { formatCurrency } from "@/lib/format";
import { useI18n } from "@/lib/i18n/context";

const BADGE_LABEL_KEY: Record<string, string> = {
  UNPAID: "crm.due.badge.UNPAID",
  PARTIAL: "crm.due.badge.PARTIAL",
  PAID: "crm.due.badge.PAID",
};

const fieldClass =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const FILTER_KEY: Record<DuesStatus, string> = {
  OUTSTANDING: "crm.due.filter.OUTSTANDING",
  UNPAID: "crm.due.filter.UNPAID",
  PARTIAL: "crm.due.filter.PARTIAL",
  PAID: "crm.due.filter.PAID",
};

const BADGE_CLASS: Record<DueRow["status"], string> = {
  UNPAID: "bg-destructive/10 text-destructive",
  PARTIAL: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  PAID: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
};

const TYPE_KEY: Record<string, string> = {
  DINE_IN: "crm.due.type.DINE_IN",
  TAKEAWAY: "crm.due.type.TAKEAWAY",
  DELIVERY: "crm.due.type.DELIVERY",
  DRIVE_THRU: "crm.due.type.DRIVE_THRU",
  QR_ORDER: "crm.due.type.QR_ORDER",
  KIOSK: "crm.due.type.KIOSK",
  PHONE: "crm.due.type.PHONE",
};

const METHOD_KEY: Record<string, string> = {
  CASH: "crm.due.method.CASH",
  CARD: "crm.due.method.CARD",
  UPI: "crm.due.method.UPI",
  OTHER: "crm.due.method.OTHER",
};

export default function CustomerDuesPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const [status, setStatus] = useState<DuesStatus>("OUTSTANDING");
  const [customerId, setCustomerId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [paying, setPaying] = useState<string | null>(null);

  const { data, isLoading, isError, error, isFetching, refetch } = useDues(branchId, { status, customerId, from, to });
  // The customer dropdown always lists everyone who currently owes, whatever else is filtered.
  const { data: owing } = useDues(branchId, { status: "OUTSTANDING", customerId: "", from: "", to: "" });
  const { data: display } = useDisplaySettings(branchId);
  const restaurantName = display?.restaurant.name ?? null;
  const showPaid = status === "PAID";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/customers" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> {t("crm.common.customers")}
        </Link>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("crm.due.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("crm.due.subtitle")}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">{t("crm.due.totalOutstanding")}</p>
          <p className="text-2xl font-semibold tabular-nums">{formatCurrency(owing?.totalOutstanding ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">{t("crm.due.customersWhoOwe")}</p>
          <p className="text-2xl font-semibold tabular-nums">{owing?.customers.length ?? 0}</p>
        </Card>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">{t("crm.due.statusLabel")}</span>
          <select className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value as DuesStatus)}>
            {(Object.keys(FILTER_KEY) as DuesStatus[]).map((value) => (
              <option key={value} value={value}>{t(FILTER_KEY[value])}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">{t("crm.due.customer")}</span>
          <select className={fieldClass} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">{t("crm.due.allCustomers")}</option>
            {owing?.customers.map((c) => (
              <option key={c.customerId} value={c.customerId}>
                {t("crm.due.owesOption", { name: c.name ?? t("crm.due.unnamed"), amount: formatCurrency(c.owed) })}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">{t("crm.due.from")}</span>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">{t("crm.due.to")}</span>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </label>
        {(customerId || from || to || status !== "OUTSTANDING") && (
          <Button type="button" variant="ghost" size="sm" onClick={() => { setStatus("OUTSTANDING"); setCustomerId(""); setFrom(""); setTo(""); }}>
            {t("crm.due.clearFilters")}
          </Button>
        )}
      </div>

      {isError ? (
        <QueryError error={error} what={t("crm.due.queryWhat")} retrying={isFetching} onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-lg" />
          ))}
        </div>
      ) : !data || data.rows.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {showPaid ? t("crm.due.emptyPaid") : t("crm.due.empty")}
        </Card>
      ) : (
        <Card className="flex flex-col divide-y divide-border p-0">
          {data.rows.map((r) => {
            const reminder = buildReminderLink({
              customerName: r.customer.name,
              phone: r.customer.phone,
              orderNumber: r.orderNumber,
              balance: r.balance,
              balanceText: formatCurrency(r.balance),
              restaurantName,
            });
            return (
              <div key={r.orderId} className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {r.customer.name ?? t("crm.customers.unnamed")}
                      <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_CLASS[r.status]}`}>{t(BADGE_LABEL_KEY[r.status])}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {t("crm.due.billLine", {
                        number: r.orderNumber,
                        type: TYPE_KEY[r.type] ? t(TYPE_KEY[r.type]) : r.type.replace("_", " ").toLowerCase(),
                        date: day(r.createdAt),
                      })}
                      {r.customer.phone ? ` · ${r.customer.phone}` : ` · ${t("crm.due.noPhoneSaved")}`}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    {showPaid ? (
                      <p className="font-semibold">{t("crm.due.paidAmount", { amount: formatCurrency(r.total) })}</p>
                    ) : (
                      <>
                        <p className="text-lg font-semibold">{t("crm.due.dueAmount", { amount: formatCurrency(r.balance) })}</p>
                        <p className="text-xs text-muted-foreground">
                          {t("crm.due.ofAndPaid", { total: formatCurrency(r.total), paid: formatCurrency(r.paid) })}
                        </p>
                      </>
                    )}
                  </div>
                </div>

                {r.payments.length > 0 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-muted-foreground">{t("crm.due.paymentHistory", { count: r.payments.length })}</summary>
                    <ul className="mt-2 flex flex-col gap-1 pl-1">
                      {r.payments.map((p) => (
                        <li key={p.id} className="flex justify-between gap-3 tabular-nums">
                          <span>{day(p.at)} · {METHOD_KEY[p.method] ? t(METHOD_KEY[p.method]) : p.method.replace("_", " ").toLowerCase()}</span>
                          <span>{formatCurrency(p.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {!showPaid && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" onClick={() => setPaying(r.orderId)}>
                      {t("crm.due.recordPayment")}
                    </Button>
                    {reminder.ok ? (
                      <a
                        href={reminder.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-input px-2.5 text-sm hover:bg-secondary"
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> {t("crm.due.remindWhatsApp")}
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">{reminder.reason}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}

      <PayDueDialog branchId={branchId} orderId={paying} open={paying !== null} onOpenChange={(o) => !o && setPaying(null)} />
    </div>
  );
}

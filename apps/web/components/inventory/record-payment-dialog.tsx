"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PaymentMethodButtons } from "@/components/pos/payment-method-buttons";
import { Label } from "@/components/ui/label";
import { useRecordSupplierPayment, type SupplierInvoice } from "@/hooks/use-inventory";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { useI18n } from "@/lib/i18n/context";
import { useDisplaySettings } from "@/hooks/use-settings";

const METHODS = ["CASH", "CARD", "UPI", "BANK_TRANSFER", "WALLET", "OTHER"] as const;
// UPI deep links are an Indian rail (NPCI); hide them for other branch
// countries (supplier payments in Greece go by card/bank transfer).
const METHODS_BY_COUNTRY = (country: string | undefined): readonly (typeof METHODS)[number][] =>
  country?.toUpperCase() === "IN" ? METHODS : METHODS.filter((m) => m !== "UPI");

export function RecordPaymentDialog({
  branchId,
  invoice,
}: {
  branchId: string | null;
  invoice: SupplierInvoice;
}) {
  const { t } = useI18n();
  const { data: settings } = useDisplaySettings(branchId);
  const [open, setOpen] = useState(false);
  const remaining = Number(invoice.totalAmount) - Number(invoice.amountPaid);
  const [amount, setAmount] = useState(() => String(remaining));
  const [method, setMethod] = useState<(typeof METHODS)[number]>("CASH");
  const [reference, setReference] = useState("");
  const recordPayment = useRecordSupplierPayment(branchId);

  const canSubmit = Number(amount) > 0 && Number(amount) <= remaining;

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    recordPayment.mutate(
      {
        invoiceId: invoice.id,
        dto: { amount: Number(amount), paymentMethod: method, reference: reference || undefined },
      },
      {
        onSuccess: () => {
          toast.success(t("inv.c.paymentRecorded"));
          setOpen(false);
          setReference("");
        },
        onError: (err) =>
          toast.error(err instanceof ApiError ? err.message : t("inv.c.couldNotRecordPayment")),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline">{t("inv.c.recordPayment")}</Button>} />
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("inv.c.recordAPayment")}</DialogTitle>
          </DialogHeader>

          <p className="text-sm text-muted-foreground">
            {invoice.invoiceNumber} — {formatCurrency(remaining)} {t("inv.c.remainingOf")}{" "}
            {formatCurrency(Number(invoice.totalAmount))}
          </p>

          <div className="flex flex-col gap-2">
            <Label>{t("inv.c.amount")}</Label>
            <Input
              type="number"
              min="0"
              max={remaining}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>{t("inv.c.method")}</Label>
            <PaymentMethodButtons methods={METHODS_BY_COUNTRY(settings?.branch.country)} value={method} onChange={setMethod} label={t("inv.c.paymentMethod")} />
          </div>

          <div className="flex flex-col gap-2">
            <Label>{t("inv.c.reference")}</Label>
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={t("inv.c.referencePlaceholder")}
            />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={!canSubmit || recordPayment.isPending}>
              {recordPayment.isPending ? t("inv.c.recording") : t("inv.c.recordPayment")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { CheckCircle2, FlaskConical, Loader2, Radio, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  useActiveGateway,
  useCreateGatewayPayment,
  useRefreshGatewayPayment,
  type GatewayPaymentRow,
} from "@/hooks/use-payment-gateways";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { fromMinorUnits } from "@/lib/money-units";
import { useI18n } from "@/lib/i18n/context";

/**
 * Viva Cloud Terminal (EFT POS / Cloud REST): the SERVER dispatches the sale to
 * a registered terminal and the POS polls the session. Unlike the App-to-App
 * panel there is nothing for this browser to open — no custom URL scheme, no
 * QR to scan from here, no callback URL to paste. That is the whole point:
 * a desktop browser has no app identity, so App-to-App cannot work there,
 * while this path is just HTTP.
 *
 * The outcome is still decided server-side only: /refresh asks Viva for the
 * session and books the bill on statusId/eventId, never on anything the
 * terminal UI claims.
 */
export function CloudTerminalPayment({
  orderId,
  branchId,
  disabled,
  splitGroupId,
  equalShareCount,
  rail,
}: {
  orderId: string;
  branchId: string;
  disabled?: boolean;
  /** Charge only this split guest's share instead of the whole bill. */
  splitGroupId?: string;
  /** Equal "split between N guests": charge one of N outstanding shares. */
  equalShareCount?: number;
  /** CARD (default) or IRIS: the rail recorded on the intent. */
  rail?: "CARD" | "IRIS";
}) {
  const { t } = useI18n();
  const { data: active } = useActiveGateway();
  const create = useCreateGatewayPayment(branchId);
  const refresh = useRefreshGatewayPayment(branchId);
  const [pay, setPay] = useState<GatewayPaymentRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Stop polling as soon as the server reports a terminal status. The server
  // is the only thing that decides PAID — this loop merely asks it again.
  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => stopPolling, []);

  const settle = (id: string) => {
    refresh.mutate(id, {
      onSuccess: (r) => {
        setPay(r);
        if (r.status !== "CREATED") stopPolling();
      },
      // A failed refresh (provider unreachable, auth expired, 5xx) used to
      // keep the spinner running forever — the cashier saw "waiting" while
      // the server was erroring. Show it and stop the loop; the cashier can
      // retry or re-create the intent.
      onError: (e) => {
        stopPolling();
        setError(
          e instanceof ApiError
            ? e.message
            : t("pos.online.createError"),
        );
      },
    });
  };

  const startPolling = (id: string) => {
    stopPolling();
    pollRef.current = setInterval(() => settle(id), 3000);
  };

  if (!active || active.provider !== "viva-cloud-terminal" || !branchId) {
    return null;
  }

  const start = () => {
    setError(null);
    create.mutate(
      { orderId, splitGroupId, equalShareCount, rail },
      {
        onSuccess: (r) => {
          setPay(r);
          startPolling(r.id);
        },
        onError: (e) =>
          setError(
            e instanceof ApiError ? e.message : t("pos.online.createError"),
          ),
      },
    );
  };

  const amount = pay
    ? formatCurrency(fromMinorUnits(pay.amountMinor, pay.currency), pay.currency)
    : "";
  const waiting = pay?.status === "CREATED";
  const failed =
    pay?.status === "FAILED" || pay?.status === "EXPIRED" || error !== null;

  return (
    <section
      className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
      aria-label={t("pos.online.payWithAria", { provider: active.name })}
    >
      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Radio className="h-4 w-4" aria-hidden />{" "}
        {rail === "IRIS" ? t("pos.vivacloud.titleIris") : active.name}
        {active.mode === "TEST" && (
          <span className="inline-flex items-center gap-1 rounded bg-warning/10 px-1.5 py-0.5 text-xs text-warning">
            <FlaskConical className="h-3 w-3" aria-hidden />{" "}
            {t("pos.online.testMode")}
          </span>
        )}
      </div>

      {!pay || (failed && pay?.status !== "CREATED") ? (
        <>
          <p className="text-xs text-muted-foreground">
            {rail === "IRIS"
              ? t("pos.vivacloud.descriptionIris")
              : t("pos.vivacloud.description")}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={disabled || create.isPending}
            onClick={start}
          >
            {create.isPending
              ? t("pos.online.creating")
              : rail === "IRIS"
                ? t("pos.vivacloud.startIris")
                : t("pos.vivacloud.start")}
          </Button>
        </>
      ) : null}

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {pay && (
        <div className="flex flex-col items-center gap-1 rounded-lg border border-border p-3 text-sm">
          <span className="font-medium">{amount}</span>
          <span className="text-xs text-muted-foreground">
            {waiting ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />{" "}
                {t("pos.vivacloud.waiting")}
              </span>
            ) : (
              pay.status
            )}
          </span>
        </div>
      )}

      {waiting && (
        <>
          {pay?.note && (
            <p className="text-center text-xs text-muted-foreground">
              {pay.note}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground">
            {t("pos.vivacloud.noCollectHint")}
          </p>
        </>
      )}

      {pay?.status === "SUCCEEDED" && (
        <div className="flex items-center justify-center gap-2 text-sm text-success">
          <CheckCircle2 className="h-4 w-4" aria-hidden />{" "}
          {t("pos.viva.paid")}
        </div>
      )}
      {failed && (
        <>
          <div className="flex items-center justify-center gap-2 text-sm text-destructive">
            <XCircle className="h-4 w-4" aria-hidden />{" "}
            {t("pos.viva.failed")}
          </div>
          {/* The note the server stored says WHY (no terminal, wrong terminal
              id, declined, timeout) — show it instead of a generic line. */}
          {pay?.note && (
            <p className="text-center text-xs text-muted-foreground">{pay.note}</p>
          )}
        </>
      )}
    </section>
  );
}

"use client";

import { ApiError } from "@/lib/api";
import { CloudOff, Flame, Globe, Printer, Star, Timer, X } from "lucide-react";
import { useEffect, useState } from "react";
import { StatusNote, useNoteToast } from "@/components/ui/status-note";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContactDetailsDialog } from "@/components/contact-details-dialog";
import { ReasonDialog } from "@/components/orders/reason-dialog";
import { useCallBuzzer } from "@/hooks/use-paging";
import { hasPermission, useCurrentUser } from "@/hooks/use-auth";
import {
  NEXT_STATUS,
  useRejectKot,
  useReprintKot,
  useSetKotPriority,
  useUpdateKotStatus,
  type KotTicket,
} from "@/hooks/use-kds";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/context";

const STATUS_LABEL: Record<string, string> = {
  NEW: "misc.order.accept.new",
  ACCEPTED: "misc.order.accept.accepted",
  PREPARING: "misc.order.accept.preparing",
  READY: "misc.order.accept.ready",
};

const REJECT_REASON_KEYS = [
  "misc.kds.rejectReason.outOfStock",
  "misc.kds.rejectReason.itemUnavailable",
  "misc.kds.rejectReason.kitchenBusy",
  "misc.kds.rejectReason.equipment",
];

// A ticket this young is new enough to draw the eye (and it stops on its own).
const FRESH_MINUTES = 2;

function useElapsedMinutes(createdAt: string) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const compute = () =>
      setElapsed(Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000)));
    compute();
    const id = setInterval(compute, 30_000);
    return () => clearInterval(id);
  }, [createdAt]);
  return elapsed;
}

function customerDisplayName(order: KotTicket["order"]) {
  return order.customer?.name || order.guestName || null;
}

function customerPhone(order: KotTicket["order"]) {
  return order.customer?.phone || null;
}

export function TicketCard({ ticket, branchId }: { ticket: KotTicket; branchId: string | null }) {
  const { t } = useI18n();
  const elapsed = useElapsedMinutes(ticket.createdAt);
  const updateStatus = useUpdateKotStatus(branchId);
  const setPriority = useSetKotPriority(branchId);
  const reprint = useReprintKot(branchId);
  const { note, clear: clearNote, toast } = useNoteToast();
  const nextStatus = NEXT_STATUS[ticket.status];
  const isLate = elapsed >= 15;
  const isFresh = ticket.status === "NEW" && elapsed < FRESH_MINUTES;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const reject = useRejectKot(branchId);
  const callBuzzer = useCallBuzzer(branchId);
  const { data: me } = useCurrentUser();
  // Rejecting before cooking starts is for anyone on the kitchen screen; food
  // already on the stove is a manager's call (the server enforces the same).
  const started = ticket.status === "PREPARING";
  const canReject =
    (ticket.status === "NEW" || ticket.status === "ACCEPTED" || started) &&
    (!started || hasPermission(me?.user, "orders.cancel"));

  return (
    <Card
      className={cn(
        "flex shrink-0 flex-col gap-3 p-4",
        (isLate || ticket.isPriority) && "border-warning/50 ring-1 ring-warning/30",
        isFresh && "border-primary ring-2 ring-primary/40 motion-safe:animate-pulse",
      )}
    >
      <StatusNote note={note} onClear={clearNote} />
      <ReasonDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title={t("misc.kds.reject.title", { number: ticket.order.orderNumber })}
        description={
          ticket.order.table
            ? t("misc.kds.reject.descriptionTable", { number: ticket.order.table.number })
            : t("misc.kds.reject.description")
        }
        warning={started ? t("misc.kds.reject.warningStarted") : undefined}
        reasons={REJECT_REASON_KEYS.map((key) => t(key))}
        confirmLabel={t("misc.kds.reject.confirm")}
        keepLabel={t("misc.kds.reject.keep")}
        onSubmit={(reason) =>
          reject.mutateAsync({ id: ticket.id, reason, confirmStarted: started ? true : undefined })
        }
      />
      <ContactDetailsDialog
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        title={t("misc.kds.orderTitle", { number: ticket.order.orderNumber })}
        name={customerDisplayName(ticket.order)}
        subtitle={ticket.order.table ? t("misc.kds.tableLabel", { number: ticket.order.table.number }) : ticket.order.type}
        phone={customerPhone(ticket.order)}
        waMessage={t("misc.kds.waMessage", { name: customerDisplayName(ticket.order) ?? "", number: ticket.order.orderNumber })}
      />
      <button
        type="button"
        onClick={() => setDetailsOpen(true)}
        className="flex items-center justify-between rounded-md text-left transition hover:opacity-80"
        title={t("misc.kds.viewCustomerDetails")}
      >
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            #{ticket.order.orderNumber}
            {ticket.isPriority && <Star className="h-3.5 w-3.5 fill-warning text-warning" />}
            {ticket.order.channel === "ONLINE" && (
              <Globe className="h-3.5 w-3.5 text-muted-foreground" aria-label={t("misc.kds.onlineOrderAria")} />
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {ticket.order.table ? t("misc.kds.tableLabel", { number: ticket.order.table.number }) : ticket.order.type}
            {ticket.station && ` · ${ticket.station.name}`}
            {customerDisplayName(ticket.order) && ` · ${customerDisplayName(ticket.order)}`}
          </p>
        </div>
        <div
          className={cn(
            "flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium tabular-nums",
            isLate ? "bg-warning/15 text-warning" : "bg-secondary text-muted-foreground",
          )}
        >
          <Timer className="h-3 w-3" />
          {elapsed}m
        </div>
      </button>

      {ticket.savedOnPhone && (
        <p className="flex items-center gap-1.5 text-xs text-warning">
          <CloudOff className="h-3 w-3" aria-hidden /> {t("misc.kds.savedOnPhone")}
        </p>
      )}

      {ticket.order.notes && (
        <p className="flex items-start gap-1 rounded-lg bg-warning/10 px-2 py-1.5 text-xs text-warning">
          <Flame className="mt-0.5 h-3 w-3 shrink-0" /> {ticket.order.notes}
        </p>
      )}

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        {ticket.items.map((item) => (
          <div key={item.id} className="text-sm">
            <p className="font-medium text-foreground">
              {item.orderItem.quantity}× {item.orderItem.nameSnapshot}
            </p>
            {item.orderItem.modifiers.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {item.orderItem.modifiers.map((m) => m.nameSnapshot).join(", ")}
              </p>
            )}
            {item.orderItem.kitchenNote && (
              <p className="flex items-center gap-1 text-xs text-warning">
                <Flame className="h-3 w-3" /> {item.orderItem.kitchenNote}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        {ticket.status === "READY" && ticket.order.table && (
          <Button
            size="sm"
            variant="outline"
            disabled={callBuzzer.isPending}
            onClick={() =>
              callBuzzer.mutate(
                { orderId: ticket.orderId },
                {
                  onSuccess: (r) =>
                    r.call.state === "FAILED"
                      ? toast.error(t("misc.kds.err.buzzerNoAnswer", { reason: r.call.error ?? t("misc.kds.err.noAnswer") }))
                      : r.deviceOnline === false
                        ? toast.error(t("misc.kds.err.buzzerUnreachable"))
                        : toast.success(r.duplicate ? t("misc.kds.alreadyPaging") : t("misc.kds.pagingTable", { number: ticket.order.table?.number ?? "" })),
                  onError: (e) => toast.error(e instanceof Error ? e.message : t("misc.kds.err.couldNotPage")),
                },
              )
            }
          >
            {t("misc.kds.callBuzzer")}
          </Button>
        )}
        {nextStatus && (
          <Button
            className="h-12 w-full text-base"
            disabled={updateStatus.isPending}
            onClick={() =>
              updateStatus.mutate(
                { id: ticket.id, status: nextStatus },
                {
                  onError: (err) =>
                    toast.error(
                      err instanceof ApiError
                        ? err.message
                        : t("misc.kds.err.statusFailed"),
                    ),
                  onSuccess: (res) => {
                    if (res === null) toast.success(t("misc.kds.savedWillSend"));
                  },
                },
              )
            }
          >
            {updateStatus.isPending ? t("misc.kds.updating") : t(STATUS_LABEL[ticket.status])}
          </Button>
        )}
        <div className="flex items-center gap-2">
        {canReject && (
          <Button
            variant="destructive"
            className="h-12 min-w-0 flex-1 px-4"
            onClick={() => setRejectOpen(true)}
            aria-label={t("misc.kds.rejectAria", { number: ticket.order.orderNumber })}
          >
            <X className="h-5 w-5" aria-hidden />
            {t("misc.kds.rejectLabel")}
          </Button>
        )}
        <Button
          variant="outline"
          size="icon"
          className="h-12 w-12 shrink-0"
          title={ticket.isPriority ? t("misc.kds.unmarkPriority") : t("misc.kds.markPriority")}
          aria-label={ticket.isPriority ? t("misc.kds.unmarkPriority") : t("misc.kds.markPriority")}
          disabled={setPriority.isPending}
          onClick={() =>
            setPriority.mutate({ id: ticket.id, isPriority: !ticket.isPriority })
          }
        >
          <Star className={cn("h-5 w-5", ticket.isPriority && "fill-warning text-warning")} />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-12 w-12 shrink-0"
          title={ticket.printedCount > 0 ? t("misc.kds.reprintTitle") : t("misc.kds.printTitle")}
          aria-label={ticket.printedCount > 0 ? t("misc.kds.reprintAria") : t("misc.kds.printAria")}
          disabled={reprint.isPending}
          onClick={() =>
            reprint.mutate(
              { id: ticket.id, reprint: ticket.printedCount > 0 },
              {
                onSuccess: () =>
                  toast.success(
                    ticket.printedCount > 0 ? t("misc.kds.reprintSent") : t("misc.kds.ticketSent"),
                  ),
                onError: (err) =>
                  toast.error(
                    err instanceof ApiError ? err.message : t("misc.kds.err.printNeedsConnection"),
                  ),
              },
            )
          }
        >
          <Printer className="h-5 w-5" />
        </Button>
        </div>
      </div>
    </Card>
  );
}

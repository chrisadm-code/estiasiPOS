"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { StockJournalVoucher } from "@/components/inventory/stock-journal-voucher";
import { toast } from "@/lib/toast";
import { ReceivePoDialog } from "@/components/inventory/receive-po-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "@/components/ui/query-error";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBranch } from "@/hooks/use-branch";
import {
  usePurchaseOrder,
  useUpdatePurchaseOrderStatus,
  type PurchaseOrderDetail,
} from "@/hooks/use-inventory";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { formatCurrency } from "@/lib/format";

const STATUS_KEY: Record<string, string> = {
  DRAFT: "inv.pg.po.status.draft",
  SENT: "inv.pg.po.status.sent",
  PARTIALLY_RECEIVED: "inv.pg.po.status.partiallyReceived",
  RECEIVED: "inv.pg.po.status.received",
  CANCELLED: "inv.pg.po.status.cancelled",
} as const;

export default function PurchaseOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = useI18n();
  const { id } = use(params);
  const { branchId } = useBranch();
  const { data: po, isLoading, isError, error, refetch, isFetching } = usePurchaseOrder(branchId, id);
  const updateStatus = useUpdatePurchaseOrderStatus(branchId);
  const [making, setMaking] = useState(false);

  if (isError) {
    return <QueryError error={error} what={t("inv.pg.po.errorWhat")} onRetry={() => void refetch()} retrying={isFetching} />;
  }
  if (isLoading || !po) {
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  const send = () =>
    updateStatus.mutate(
      { id: po.id, status: "SENT" },
      {
        onSuccess: () => toast.success(t("inv.pg.po.sentToast")),
        onError: (err) => toast.error(err instanceof ApiError ? err.message : t("inv.pg.po.updateError")),
      },
    );

  const cancel = () =>
    updateStatus.mutate(
      { id: po.id, status: "CANCELLED" },
      {
        onSuccess: () => toast.success(t("inv.pg.po.cancelledToast")),
        onError: (err) => toast.error(err instanceof ApiError ? err.message : t("inv.pg.po.updateError")),
      },
    );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/inventory/purchase-orders"
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("inv.pg.po.back")}
        </Link>
        <div className="mt-2 flex items-center gap-3">
          <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{po.poNumber}</h1>
          <Badge>{t(STATUS_KEY[po.status])}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {po.supplier.name} · {t("inv.pg.po.createdBy", { name: po.createdBy.name })}{" "}
          {new Date(po.createdAt).toLocaleDateString()}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {po.status === "DRAFT" && (
          <Button size="sm" onClick={send} disabled={updateStatus.isPending}>
            {t("inv.pg.po.markSent")}
          </Button>
        )}
        {(po.status === "SENT" || po.status === "PARTIALLY_RECEIVED") && (
          <ReceivePoDialog branchId={branchId} po={po} />
        )}
        {po.status !== "CANCELLED" && (
          <Button size="sm" variant="outline" onClick={() => setMaking(true)}>{t("inv.pg.po.manufacturing")}</Button>
        )}
        {(po.status === "DRAFT" || po.status === "SENT") && (
          <Button size="sm" variant="outline" onClick={cancel} disabled={updateStatus.isPending}>
            {t("inv.pg.po.cancelOrder")}
          </Button>
        )}
      </div>

      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("inv.pg.po.col.ingredient")}</TableHead>
              <TableHead className="text-right">{t("inv.pg.po.col.ordered")}</TableHead>
              <TableHead className="text-right">{t("inv.pg.po.col.received")}</TableHead>
              <TableHead className="text-right">{t("inv.pg.po.col.unitCost")}</TableHead>
              <TableHead className="text-right">{t("inv.pg.po.col.lineTotal")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {po.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="font-medium text-foreground">
                  {item.ingredient?.name ?? item.ingredientId}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {item.quantityOrdered} {item.ingredient?.unit}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {item.quantityReceived} {item.ingredient?.unit}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(item.unitCost)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCurrency(Number(item.quantityOrdered) * Number(item.unitCost))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3 text-sm">
          <span className="text-muted-foreground">{t("inv.pg.po.col.total")}</span>
          <span className="font-semibold text-foreground">{formatCurrency(po.totalAmount)}</span>
        </div>
      </Card>

      {po.goodsReceipts.length > 0 && (
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-[18px] font-medium text-foreground">{t("inv.pg.po.goodsReceipts")}</h2>
          <div className="flex flex-col divide-y divide-border">
            {po.goodsReceipts.map((grn: PurchaseOrderDetail["goodsReceipts"][number]) => (
              <div key={grn.id} className="flex items-center justify-between py-2.5 text-sm">
                <div className="flex flex-col">
                  <span className="font-medium text-foreground">{grn.grnNumber}</span>
                  <span className="text-xs text-muted-foreground">
                    {t("inv.pg.po.receivedBy", { name: grn.receivedBy.name })} {new Date(grn.receivedAt).toLocaleDateString()}
                  </span>
                </div>
                <span className="text-muted-foreground">{t("inv.pg.po.lineItems", { count: grn.items.length })}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
      {making && (
        <StockJournalVoucher
          branchId={branchId}
          open
          onOpenChange={setMaking}
          context={{
            poId: po.id,
            poNumber: po.poNumber,
            supplier: po.supplier.name,
            batchRef: po.poNumber,
            narration: `Manufacturing from ${po.poNumber} (${po.supplier.name})`,
            sourceIds: po.items.filter((i) => Number(i.quantityReceived) > 0).map((i) => i.ingredientId),
          }}
        />
      )}
    </div>
  );
}

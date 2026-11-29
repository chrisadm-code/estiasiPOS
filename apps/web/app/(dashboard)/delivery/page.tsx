"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranch } from "@/hooks/use-branch";
import {
  useAssignmentHistory,
  useDeliveries,
  useDeliveryActions,
  useDrivers,
  useZoneActions,
  useZones,
  type DeliveryOrder,
  type DeliveryStatus,
} from "@/hooks/use-delivery";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/context";

const STATUS_LABEL: Record<DeliveryStatus, string> = {
  UNASSIGNED: "misc.delivery.status.unassigned",
  ASSIGNED: "misc.delivery.status.assigned",
  PICKED_UP: "misc.delivery.status.pickedUp",
  DELIVERED: "misc.delivery.status.delivered",
  FAILED: "misc.delivery.status.failed",
};

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function DeliveryCard({ order, branchId }: { order: DeliveryOrder; branchId: string | null }) {
  const { t } = useI18n();
  const somethingWrong = t("misc.err.somethingWrong");
  const { data: drivers } = useDrivers(branchId);
  const { assign, setStatus } = useDeliveryActions(branchId);
  const status = order.deliveryStatus ?? "UNASSIGNED";
  const [pending, setPending] = useState<string | null>(null); // rider chosen for a reassignment, waiting for a reason
  const [reason, setReason] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const { data: history } = useAssignmentHistory(branchId, order.id, showHistory);
  const chosen = drivers?.find((d) => d.id === pending);
  const doAssign = (driverId: string, why?: string) =>
    assign.mutate(
      { orderId: order.id, driverId, reason: why },
      { onSuccess: () => { setPending(null); setReason(""); }, onError: (err) => toast.error(errMsg(err, somethingWrong)) },
    );
  const move = (next: DeliveryStatus) =>
    setStatus.mutate({ orderId: order.id, status: next }, { onError: (e) => toast.error(errMsg(e, somethingWrong)) });

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-foreground">
            #{order.orderNumber} · {order.guestName ?? t("misc.delivery.guest")}
          </p>
          <p className="text-xs text-muted-foreground">
            {order.deliveryAddress ?? t("misc.delivery.addressInNotes")}
            {order.deliveryPincode && ` · ${order.deliveryPincode}`}
          </p>
          {order.deliveryPlace && <p className="text-xs text-foreground">{t("misc.delivery.landmark", { place: order.deliveryPlace })}</p>}
          {order.deliveryLat != null && order.deliveryLng != null && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${order.deliveryLat},${order.deliveryLng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-xs text-primary underline underline-offset-2"
            >
              {t("misc.delivery.sharedLocation")}
            </a>
          )}
          {order.deliveryFailedReason && <p className="text-xs text-destructive">{t("misc.delivery.notDelivered", { reason: order.deliveryFailedReason })}</p>}
          {order.deliveryPhone && (
            <a href={`tel:${order.deliveryPhone}`} className="text-xs text-primary underline underline-offset-2">
              {order.deliveryPhone}
            </a>
          )}
        </div>
        <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground">
          {t(STATUS_LABEL[status])}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {formatCurrency(order.totalAmount)} + {formatCurrency(order.deliveryFee)}{t("misc.delivery.deliveryFeeSuffix")}
        {order.deliveryZone && ` · ${order.deliveryZone.name}`}
        {order.deliveryEtaAt && ` · ${t("misc.delivery.eta", { time: time(order.deliveryEtaAt) })}`}
        {order.scheduledFor && ` · ${t("misc.delivery.scheduled", { time: time(order.scheduledFor) })}`}
      </p>
      {order.notes && <p className="text-xs italic text-muted-foreground">{order.notes}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {(status === "UNASSIGNED" || status === "ASSIGNED") && (
          <select
            aria-label={t("misc.delivery.riderAria")}
            value=""
            onChange={(e) => {
              const id = e.target.value;
              if (!id || id === order.driver?.id) return;
              if (order.driver) setPending(id); // moving it to someone else: ask why first
              else doAssign(id);
            }}
            className="rounded-lg border border-border bg-background px-2 py-1.5 text-sm"
          >
            <option value="">{order.driver ? t("misc.delivery.reassignRider") : t("misc.delivery.assignRider")}</option>
            {drivers?.filter((d) => d.id !== order.driver?.id).map((d) => (
              <option key={d.id} value={d.id}>
                {d.riderOnline ? t("misc.delivery.onShift") : t("misc.delivery.offShift")} · {d.name}
                {d.activeDeliveries > 0 ? ` ${t("misc.delivery.activeCount", { count: d.activeDeliveries })}` : ` ${t("misc.delivery.free")}`}
              </option>
            ))}
          </select>
        )}
        {order.driver && status !== "UNASSIGNED" && (
          <span className="text-xs font-medium text-foreground">{t("misc.delivery.riderPrefix", { name: order.driver.name })}</span>
        )}
        {status === "UNASSIGNED" && <span className="text-xs font-medium text-muted-foreground">{t("misc.delivery.unassigned")}</span>}
        {status === "ASSIGNED" && <Button size="sm" onClick={() => move("PICKED_UP")}>{t("misc.delivery.pickedUp")}</Button>}
        {status === "PICKED_UP" && <Button size="sm" onClick={() => move("DELIVERED")}>{t("misc.delivery.delivered")}</Button>}
        {status !== "DELIVERED" && status !== "FAILED" && (
          <Button size="sm" variant="outline" onClick={() => move("FAILED")}>
            {t("misc.delivery.markFailed")}
          </Button>
        )}
      </div>
      {pending && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-2">
          <Input aria-label={t("misc.delivery.reasonAria")} className="h-8 min-w-48 flex-1" placeholder={t("misc.delivery.reasonPlaceholder", { name: chosen?.name ?? t("misc.delivery.anotherRider") })} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          <Button size="sm" disabled={reason.trim().length < 3 || assign.isPending} onClick={() => doAssign(pending, reason)}>{t("misc.delivery.reassign")}</Button>
          <Button size="sm" variant="outline" onClick={() => { setPending(null); setReason(""); }}>{t("common.cancel")}</Button>
        </div>
      )}
      {(order.driver || showHistory) && (
        <div className="text-xs">
          <button type="button" className="text-primary underline underline-offset-2" onClick={() => setShowHistory((v) => !v)}>{showHistory ? t("misc.delivery.hideRiderHistory") : t("misc.delivery.riderHistory")}</button>
          {showHistory && (
            <ul className="mt-1 flex flex-col gap-0.5 text-muted-foreground">
              {(history ?? []).length === 0 && <li>{t("misc.delivery.noRiderChanges")}</li>}
              {(history ?? []).map((h) => (
                <li key={h.id}>{t("misc.delivery.historyLine", { time: time(h.at), from: h.from ?? t("misc.delivery.unassigned"), to: h.to ?? t("misc.delivery.unassigned"), by: h.by })}{h.reason ? ` · ${h.reason}` : ""}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function ZonesTab({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const somethingWrong = t("misc.err.somethingWrong");
  const { data: zones, isLoading } = useZones(branchId);
  const { create, remove, update } = useZoneActions(branchId);
  const [form, setForm] = useState({ name: "", fee: "40", minOrderAmount: "0", etaMinutes: "45", pincodes: "" });

  const submit = () => {
    const pincodes = form.pincodes.split(/[\s,]+/).filter(Boolean);
    if (!form.name.trim() || pincodes.length === 0) return toast.error(t("misc.delivery.zoneErrRequired"));
    create.mutate(
      {
        name: form.name.trim(),
        fee: form.fee,
        minOrderAmount: form.minOrderAmount,
        etaMinutes: Number(form.etaMinutes),
        pincodes,
        isActive: true,
      },
      {
        onSuccess: () => {
          toast.success(t("misc.delivery.zoneAdded"));
          setForm({ ...form, name: "", pincodes: "" });
        },
        onError: (e) => toast.error(errMsg(e, somethingWrong)),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Input placeholder={t("misc.delivery.zoneName")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input placeholder={t("misc.delivery.zoneFee")} inputMode="decimal" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
        <Input placeholder={t("misc.delivery.zoneMinOrder")} inputMode="decimal" value={form.minOrderAmount} onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })} />
        <Input placeholder={t("misc.delivery.zoneEta")} inputMode="numeric" value={form.etaMinutes} onChange={(e) => setForm({ ...form, etaMinutes: e.target.value })} />
        <Input placeholder={t("misc.delivery.zonePincodes")} value={form.pincodes} onChange={(e) => setForm({ ...form, pincodes: e.target.value })} />
        <div className="sm:col-span-2 lg:col-span-5">
          <Button onClick={submit} disabled={create.isPending}>{t("misc.delivery.addZone")}</Button>
          <p className="mt-2 text-xs text-muted-foreground">
            {t("misc.delivery.zonesHint")}
          </p>
        </div>
      </Card>
      <Card className="flex flex-col divide-y divide-border p-2">
        {isLoading ? (
          <Skeleton className="m-4 h-12" />
        ) : zones && zones.length > 0 ? (
          zones.map((z) => (
            <div key={z.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className={cn("font-medium", !z.isActive && "text-muted-foreground line-through")}>{z.name}</p>
                <p className="text-xs text-muted-foreground">
                  {t("misc.delivery.zoneMeta", { fee: formatCurrency(z.fee), min: formatCurrency(z.minOrderAmount), minutes: z.etaMinutes })}
                  {z.pincodes.join(", ")}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => update.mutate({ id: z.id, dto: { isActive: !z.isActive } }, { onError: (e) => toast.error(errMsg(e, somethingWrong)) })}
                >
                  {z.isActive ? t("misc.delivery.disable") : t("misc.delivery.enable")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => confirm(t("misc.delivery.deleteZoneConfirm", { name: z.name })) && remove.mutate(z.id)}
                >
                  {t("misc.delivery.deleteZoneConfirmShort")}
                </Button>
              </div>
            </div>
          ))
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("misc.delivery.noZones")}</p>
        )}
      </Card>
    </div>
  );
}

function RidersPanel({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const { data: drivers, dataUpdatedAt } = useDrivers(branchId);
  if (!drivers || drivers.length === 0) return null;
  const ago = (iso: string | null) => {
    if (!iso) return t("misc.delivery.noLocationYet");
    const m = Math.max(Math.round((dataUpdatedAt - new Date(iso).getTime()) / 60_000), 0);
    return m < 1 ? t("misc.delivery.justNow") : m < 60 ? t("misc.delivery.minutesAgo", { minutes: m }) : t("misc.delivery.hoursAgo", { hours: Math.round(m / 60) });
  };
  return (
    <section aria-labelledby="riders-h" className="flex flex-col gap-2">
      <h2 id="riders-h" className="text-sm font-medium text-foreground">
        {t("misc.delivery.ridersTitle", { count: drivers.filter((d) => d.riderOnline).length })}
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {drivers.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">
                <span className={d.riderOnline ? "text-success" : "text-muted-foreground"} aria-hidden>
                  ●
                </span>{" "}
                {d.name}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {d.riderOnline ? t("misc.delivery.online") : t("misc.delivery.offline")} · {t("misc.delivery.activeDeliveriesCount", { count: d.activeDeliveries })}
                {d.riderOnline && ` · ${ago(d.riderLocationAt)}`}
              </p>
            </div>
            {d.riderOnline && d.riderLat != null && d.riderLng != null && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${d.riderLat},${d.riderLng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs text-primary underline underline-offset-2"
              >
                {t("misc.delivery.map")}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const TAB_KEYS = {
  active: "misc.delivery.tab.active",
  history: "misc.delivery.tab.history",
  zones: "misc.delivery.tab.zones",
} as const;

export default function DeliveryPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const [tab, setTab] = useState<"active" | "history" | "zones">("active");
  const { data: orders, isLoading } = useDeliveries(branchId, tab === "history");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("misc.delivery.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("misc.delivery.subtitle")}</p>
      </div>
      <RidersPanel branchId={branchId} />
      <div className="flex gap-2">
        {(["active", "history", "zones"] as const).map((tb) => (
          <button
            key={tb}
            type="button"
            onClick={() => setTab(tb)}
            className={cn(
              "rounded-full border px-3.5 py-1 text-xs capitalize transition-colors",
              tab === tb ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-secondary",
            )}
          >
            {t(TAB_KEYS[tb])}
          </button>
        ))}
      </div>
      {tab === "zones" ? (
        <ZonesTab branchId={branchId} />
      ) : isLoading ? (
        <Skeleton className="h-24" />
      ) : orders && orders.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {orders.map((o) => (
            <DeliveryCard key={o.id} order={o} branchId={branchId} />
          ))}
        </div>
      ) : (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {tab === "active" ? t("misc.delivery.noActive") : t("misc.delivery.noCompleted")}
        </Card>
      )}
    </div>
  );
}

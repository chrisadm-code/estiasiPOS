"use client";

import { useMemo, useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { QUALITY_LABEL_KEY, QualityDialog } from "@/components/inventory/quality-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranch } from "@/hooks/use-branch";
import { type MfgReport, mfgCsvUrl, useMfgReport, useMfgSettings } from "@/hooks/use-manufacturing";
import { useStockItems } from "@/hooks/use-stock-journal";
import { DailyProduction } from "@/components/inventory/daily-production";
import { useI18n } from "@/lib/i18n/context";

const day = (d: Date) => d.toISOString().slice(0, 10);
const num = (v: string | null | undefined, dp = 2) => (v == null ? "–" : Number(v).toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp }));
const STATUS: Record<string, string> = { DRAFT: "inv.c.statusDraft", POSTED: "inv.c.statusPosted", VOIDED: "inv.c.statusReversed" };

function Section({ title, csv, children }: { title: string; csv?: string; children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">{title}</h2>{csv && <a className="text-xs underline" href={csv}>{t("inv.c.exportCsv")}</a>}</div>
      {children}
    </section>
  );
}
const Empty = ({ text }: { text: string }) => <Card className="py-8 text-center text-sm text-muted-foreground">{text}</Card>;

export function ManufacturingReportsView({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const { data: s } = useMfgSettings(branchId);
  const { data: items } = useStockItems(branchId);
  const [from, setFrom] = useState(() => day(new Date(Date.now() - 29 * 864e5)));
  const [to, setTo] = useState(() => day(new Date()));
  const [itemId, setItemId] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"date" | "cost">("date");
  const [inspect, setInspect] = useState<MfgReport["batches"][number] | null>(null);
  const filters = { from: new Date(`${from}T00:00:00`).toISOString(), to: new Date(`${to}T23:59:59.999`).toISOString(), itemId, status };
  const { data, isLoading, isError, error } = useMfgReport(branchId, filters);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = (data?.batches ?? []).filter((b) => !q || `${b.entryNo} ${b.item ?? ""} ${b.batchRef ?? ""}`.toLowerCase().includes(q));
    return sort === "cost" ? [...rows].sort((a, b) => Number(b.unitCost ?? 0) - Number(a.unitCost ?? 0)) : rows;
  }, [data, search, sort]);

  return (
    <div className="flex flex-col gap-6">
      {!embedded && (
        <>
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("inv.c.mrTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("inv.c.mrSubtitle")}</p>
      </div>
      <InventoryTabs />
        </>
      )}
      {s && !s.enabled && <Card className="p-4 text-sm text-muted-foreground">{t("inv.c.mrSwitchedOff")}</Card>}
      <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="flex flex-col gap-1.5"><Label htmlFor="r-from">{t("inv.c.from")}</Label><Input id="r-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="r-to">{t("inv.c.to")}</Label><Input id="r-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="r-item">{t("inv.c.mrFinishedItem")}</Label><select id="r-item" className={selectClass} value={itemId} onChange={(e) => setItemId(e.target.value)}><option value="">{t("inv.c.all")}</option>{(items ?? []).filter((i) => i.kind === "PREPARED").map((i) => (<option key={i.id} value={i.id}>{i.name}</option>))}</select></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="r-st">{t("inv.c.status")}</Label><select id="r-st" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{t("inv.c.all")}</option><option value="POSTED">{t("inv.c.statusPosted")}</option><option value="DRAFT">{t("inv.c.statusDraft")}</option><option value="VOIDED">{t("inv.c.statusReversed")}</option></select></div>
        <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-1"><Label htmlFor="r-search">{t("inv.c.search")}</Label><Input id="r-search" className="h-9" type="search" placeholder={t("inv.c.mrSearchPlaceholder")} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="r-sort">{t("inv.c.mrSortBy")}</Label><select id="r-sort" className={selectClass} value={sort} onChange={(e) => setSort(e.target.value as "date" | "cost")}><option value="date">{t("inv.c.mrNewestFirst")}</option><option value="cost">{t("inv.c.mrHighestCost")}</option></select></div>
      </Card>

      <DailyProduction branchId={branchId} />

      {isLoading ? (
        <div className="flex flex-col gap-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
      ) : isError ? (
        <Card className="p-6 text-sm text-destructive">{(error as Error)?.message?.includes("permission") || (error as { status?: number })?.status === 403 ? t("inv.c.mrNoPermission") : t("inv.c.mrLoadFailed")}</Card>
      ) : data ? (
        <>
          <p className="text-xs text-muted-foreground">{data.note}</p>
          <div className="flex flex-wrap gap-2">{data.statusCounts.map((c) => (<Badge key={c.status} variant="outline">{t(STATUS[c.status] ?? c.status)}: {c.count}</Badge>))}</div>

          <Section title={t("inv.c.mrBatchesByDay")} csv={mfgCsvUrl(branchId, "days", filters)}>
            {data.batchesByDay.length ? <Card className="p-0"><ul className="divide-y divide-border text-sm">{data.batchesByDay.map((d) => (<li key={d.date} className="flex justify-between px-4 py-2"><span>{d.date} · {t("inv.c.mrBatchCount", { count: d.batches })}</span><span className="tabular-nums">{num(d.totalCost)}</span></li>))}</ul></Card> : <Empty text={t("inv.c.mrNoPostedBatches")} />}
          </Section>

          <Section title={t("inv.c.mrFinishedItems")} csv={mfgCsvUrl(branchId, "produced", filters)}>
            {data.produced.length ? <Card className="p-0"><ul className="divide-y divide-border text-sm">{data.produced.map((p) => (<li key={p.itemId} className="grid grid-cols-[1fr_auto] gap-2 px-4 py-2"><span className="font-medium">{p.name}<span className="block text-xs font-normal text-muted-foreground">{t("inv.c.mrBatchCount", { count: p.batches })} · {t("inv.c.mrTotalCost", { cost: num(p.totalCost) })}</span></span><span className="text-right tabular-nums">{p.quantity} {p.unit}<span className="block text-xs text-muted-foreground">{t("inv.c.mrPerUnit", { cost: num(p.avgUnitCost, 4) })}</span></span></li>))}</ul></Card> : <Empty text={t("inv.c.mrNothingProduced")} />}
          </Section>

          <Section title={t("inv.c.mrIngredientsConsumed")} csv={mfgCsvUrl(branchId, "consumed", filters)}>
            {data.consumed.length ? <Card className="p-0"><ul className="divide-y divide-border text-sm">{data.consumed.map((c, i) => (<li key={i} className="flex justify-between gap-3 px-4 py-2"><span>{c.date} · {c.name}</span><span className="tabular-nums">{c.quantity} {c.unit} · {num(c.cost)}</span></li>))}</ul></Card> : <Empty text={t("inv.c.mrNoConsumed")} />}
          </Section>

          <Section title={t("inv.c.mrAdditionalCosts")} csv={mfgCsvUrl(branchId, "costs", filters)}>
            {data.additionalByCategory.length ? <Card className="p-0"><ul className="divide-y divide-border text-sm">{data.additionalByCategory.map((c) => (<li key={c.category} className="flex justify-between px-4 py-2"><span>{c.category}</span><span className="tabular-nums">{num(c.amount)}</span></li>))}</ul></Card> : <Empty text={t("inv.c.mrNoAdditionalCosts")} />}
          </Section>

          <Section title={t("inv.c.mrProductionHistory")} csv={mfgCsvUrl(branchId, "batches", filters)}>
            {shown.length ? <ul className="flex flex-col gap-2">{shown.map((b) => (
              <li key={b.id}><Card className="flex flex-col gap-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{b.entryNo}</span><Badge variant={b.status === "POSTED" ? "default" : "outline"}>{t(STATUS[b.status] ?? b.status)}</Badge><span className="text-muted-foreground">{new Date(b.producedAt).toLocaleString()}</span></div>
                <div>{b.quantity} {b.unit} {b.item}</div>
                <div className="grid grid-cols-2 gap-x-4 text-xs text-muted-foreground sm:grid-cols-4"><span>{t("inv.c.mrIngredients", { cost: num(b.ingredientCost) })}</span><span>{t("inv.c.mrAdditional", { cost: num(b.additionalCost) })}</span><span>{t("inv.c.mrTotal", { cost: num(b.totalCost) })}</span><span>{t("inv.c.mrPerUnitShort", { cost: num(b.unitCost, 4) })}</span></div>
                {b.status !== "DRAFT" && (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-4">
                    <span>{t("inv.c.mrMenuPriceAtPosting")} <b className="text-foreground">{b.sellingPriceAtPost == null ? t("inv.c.mrNotRecorded") : num(b.sellingPriceAtPost)}</b></span>
                    <span>{t("inv.c.mrPriceChangedTo")} <b className="text-foreground">{b.priceChange ? num(b.priceChange.newPrice) : t("inv.c.mrNoChange")}</b></span>
                    <span>{t("inv.c.mrBatchRef")} <b className="text-foreground">{b.batchRef ?? "–"}</b></span>
                    <span>{t("inv.c.mrMade", { date: b.manufacturedOn ? new Date(b.manufacturedOn).toLocaleDateString() : "–", expiry: b.expiryDate ? new Date(b.expiryDate).toLocaleDateString() : "–" })}</span>
                  </div>
                )}
                {b.status === "POSTED" && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted-foreground">{t("inv.c.mrQuality")}</span>
                    {b.quality ? <Badge variant={b.quality.result === "PASS" ? "default" : "outline"}>{t(QUALITY_LABEL_KEY[b.quality.result])}{b.quality.grade ? ` · ${b.quality.grade}` : ""}</Badge> : <span className="font-medium text-foreground">{t("inv.c.mrQualityNotRecorded")}</span>}
                    {b.quality?.notes && <span className="text-muted-foreground">{b.quality.notes}</span>}
                    {s?.canQuality && <Button type="button" variant="outline" className="ml-auto h-9" onClick={() => setInspect(b)}>{b.quality ? t("inv.c.mrChangeInspection") : t("inv.c.mrRecordInspection")}</Button>}
                  </div>
                )}
                {b.corrects && <div className="text-xs text-muted-foreground">{t("inv.c.mrCorrects", { number: b.corrects })}</div>}
                {b.correctedBy.length > 0 && <div className="text-xs text-muted-foreground">{t("inv.c.mrReplacedBy", { numbers: b.correctedBy.join(", ") })}</div>}
                {b.voidReason && <div className="text-xs text-muted-foreground">{t("inv.c.mrReversedReason", { reason: b.voidReason })}</div>}
                <details className="mt-1 text-xs">
                  <summary className="flex h-9 cursor-pointer items-center font-medium text-foreground">{t("inv.c.mrViewVoucher")}</summary>
                  <div className="grid gap-3 pt-1 md:grid-cols-2">
                    <div><h3 className="mb-1 font-semibold">{t("inv.c.sourceConsumption")}</h3><ul className="divide-y divide-border">{b.lines.filter((l) => l.role === "INPUT").map((l, i) => (<li key={i} className="flex justify-between gap-2 py-1"><span>{l.item}<span className="block text-muted-foreground">{l.quantity} {l.unit}{l.rate ? ` × ${num(l.rate, 4)}` : ""}</span></span><span className="tabular-nums">{num(l.amount)}</span></li>))}</ul>
                      {b.additionalCosts.length > 0 && <ul className="mt-1 divide-y divide-border border-t border-border">{b.additionalCosts.map((c, i) => (<li key={i} className="flex justify-between gap-2 py-1"><span>{c.category}{c.included ? "" : ` ${t("inv.c.mrNotCounted")}`}</span><span className="tabular-nums">{num(c.amount)}</span></li>))}</ul>}</div>
                    <div><h3 className="mb-1 font-semibold">{t("inv.c.destinationProduction")}</h3><ul className="divide-y divide-border">{b.lines.filter((l) => l.role === "OUTPUT").map((l, i) => (<li key={i} className="flex justify-between gap-2 py-1"><span>{l.item}</span><span className="tabular-nums">{l.quantity} {l.unit}</span></li>))}</ul>
                      <p className="mt-1 text-muted-foreground">{t("inv.c.mrCostPerUnitTotal", { cost: num(b.unitCost, 4), total: num(b.totalCost) })}</p></div>
                  </div>
                </details>
              </Card></li>))}</ul> : <Empty text={t("inv.c.mrNoBatches")} />}
          </Section>

          <Section title={t("inv.c.mrPriceChanges")} csv={mfgCsvUrl(branchId, "prices", filters)}>
            {data.priceChanges.length ? <Card className="p-0"><ul className="divide-y divide-border text-sm">{data.priceChanges.map((p) => (<li key={p.id} className="grid gap-1 px-4 py-2 sm:grid-cols-[1fr_auto]"><span className="font-medium">{p.item}<span className="block text-xs font-normal text-muted-foreground">{t("inv.c.mrPriceChangeMeta", { by: p.by ?? "–", at: new Date(p.changedAt).toLocaleString(), batch: p.entryNo ?? "–" })}</span></span><span className="tabular-nums">{num(p.oldPrice)} → <b>{num(p.newPrice)}</b><span className="block text-xs text-muted-foreground">{t("inv.c.mrUnitCostThen", { cost: num(p.unitCost ?? undefined, 4) })}</span></span></li>))}</ul></Card> : <Empty text={t("inv.c.mrNoPriceChanges")} />}
          </Section>
        </>
      ) : null}
    {inspect && <QualityDialog branchId={branchId} batch={inspect} onClose={() => setInspect(null)} />}
    </div>
  );
}

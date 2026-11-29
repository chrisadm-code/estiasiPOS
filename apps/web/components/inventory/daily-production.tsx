"use client";

import { useState } from "react";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type DailyVoucher, dailyCsvUrl, useDailyReport } from "@/hooks/use-manufacturing";
import { usePlaces, useStockItems } from "@/hooks/use-stock-journal";
import { useI18n } from "@/lib/i18n/context";

const iso = (d: Date) => d.toLocaleDateString("en-CA");
const n2 = (v: string | null | undefined) => (v == null || v === "" ? "–" : Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const sgn = (v: string | null) => (v == null ? "–" : `${Number(v) > 0 ? "+" : ""}${v}`);

/** "On this day, what was consumed and what was produced": one block per local date, posted vouchers only, with filters, drill-down and CSV. */
export function DailyProduction({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 6 * 864e5)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [productId, setProductId] = useState("");
  const [batchRef, setBatchRef] = useState("");
  const [po, setPo] = useState("");
  const [locationId, setLocationId] = useState("");
  const filters = { from, to, productId, batchRef, po, locationId };
  const { data: items } = useStockItems(branchId);
  const { data: places } = usePlaces(branchId);
  const { data, isLoading, isError } = useDailyReport(branchId, filters);

  return (
    <section aria-label={t("inv.c.dailyProductionAria")} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t("inv.c.dailyProductionHeading")}</h2>
        <a className="text-xs underline" href={dailyCsvUrl(branchId, filters)}>{t("inv.c.exportCsvTheseFilters")}</a>
      </div>
      <Card className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="flex flex-col gap-1.5"><Label htmlFor="d-from">{t("inv.c.from")}</Label><Input id="d-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="d-to">{t("inv.c.to")}</Label><Input id="d-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="d-prod">{t("inv.c.product")}</Label><select id="d-prod" className={selectClass} value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">{t("inv.c.all")}</option>{(items ?? []).filter((i) => i.kind === "PREPARED").map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="d-batch">{t("inv.c.batchOrReference")}</Label><Input id="d-batch" value={batchRef} onChange={(e) => setBatchRef(e.target.value)} placeholder={t("inv.c.containsPlaceholder")} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="d-po">{t("inv.c.poOrSupplier")}</Label><Input id="d-po" value={po} onChange={(e) => setPo(e.target.value)} placeholder={t("inv.c.poOrNamePlaceholder")} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="d-place">{t("inv.c.place")}</Label><select id="d-place" className={selectClass} value={locationId} onChange={(e) => setLocationId(e.target.value)}><option value="">{t("inv.c.all")}</option>{(places ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      </Card>
      {isLoading ? <Card className="py-8 text-center text-sm text-muted-foreground">{t("inv.c.loading")}</Card>
        : isError ? <Card className="p-4 text-sm text-destructive">{t("inv.c.dailyReportError")}</Card>
        : data && data.days.length ? (
          <>
            {data.days.map((d) => (
              <Card key={d.date} className="p-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-sm">
                  <span className="font-semibold">{new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
                  <span className="text-xs text-muted-foreground">{t("inv.c.dailyVoucherCount", { count: d.vouchers.length })} · <b className="text-foreground">{n2(d.totalCost)}</b></span>
                </div>
                <div className="grid gap-4 p-4 text-sm md:grid-cols-2">
                  <div><h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{t("inv.c.dailyConsumedHeading")}</h3><ul className="divide-y divide-border">{d.consumed.map((c) => <li key={c.ingredientId} className="flex justify-between gap-2 py-1"><span>{c.name}</span><span className="tabular-nums">{c.quantity} {c.unit} · {n2(c.cost)}</span></li>)}</ul></div>
                  <div><h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{t("inv.c.dailyProducedHeading")}</h3><ul className="divide-y divide-border">{d.produced.map((p) => <li key={p.ingredientId} className="flex justify-between gap-2 py-1"><span>{p.name}</span><span className="text-right tabular-nums">{p.good} {p.unit}{Number(p.rejected) > 0 ? ` · ${t("inv.c.dailyRejected", { count: p.rejected })}` : ""}<span className="block text-xs text-muted-foreground">{t("inv.c.dailyCostPerGoodUnit", { total: n2(p.allocatedCost), unit: n2(p.unitCost) })}</span></span></li>)}</ul></div>
                </div>
                <ul className="divide-y divide-border border-t border-border">{d.vouchers.map((v) => <VoucherBlock key={v.id} v={v} />)}</ul>
              </Card>
            ))}
            <p className="text-xs text-muted-foreground">{t("inv.c.dailyRangeTotal", { count: data.totals.vouchers, cost: n2(data.totals.totalCost), note: data.note, timezone: data.timezone })}</p>
          </>
        ) : <Card className="py-8 text-center text-sm text-muted-foreground">{t("inv.c.dailyNoVouchers")}</Card>}
    </section>
  );
}

function VoucherBlock({ v }: { v: DailyVoucher }) {
  const { t } = useI18n();
  return (
    <li className="px-4 py-2 text-sm">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold">{v.entryNo}</span>
          {v.batchRef && <span className="text-muted-foreground">{t("inv.c.dailyBatchLabel", { ref: v.batchRef })}</span>}
          {v.sourcePo && <Badge variant="outline">{v.sourcePo}{v.sourceSupplier ? ` · ${v.sourceSupplier}` : ""}</Badge>}
          <Badge variant="outline">{v.recipe ? t("inv.c.dailyRecipeBadge", { name: v.recipe.name }) : t("inv.c.dailyNoRecipeBaseline")}</Badge>
          <span className="ml-auto tabular-nums">{v.outputs.map((o) => `${o.good} ${o.unit.toLowerCase()} ${o.name}`).join(", ")} · {t("inv.c.dailyCostLabel", { cost: n2(v.totalCost) })}</span>
        </summary>
        <div className="mt-2 grid gap-4 md:grid-cols-2">
          <div>
            <h4 className="mb-1 text-xs font-semibold">{t("inv.c.sourceConsumption")}</h4>
            <table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="py-1 font-medium">{t("inv.c.item")}</th><th className="text-right font-medium">{t("inv.c.dailyUsedHeader")}</th><th className="text-right font-medium">{t("inv.c.dailyExpectedHeader")}</th><th className="text-right font-medium">{t("inv.c.dailyVarPercentHeader")}</th><th className="text-right font-medium">{t("inv.c.dailyRateHeader")}</th><th className="text-right font-medium">{t("inv.c.dailyCostHeader")}</th></tr></thead>
              <tbody>{v.inputs.map((i) => <tr key={i.ingredientId} className="border-t border-border"><td className="py-1">{i.name}{i.location ? ` · ${i.location}` : ""}{i.lot ? ` · ${t("inv.c.dailyLot", { lot: i.lot })}` : ""}{i.directTo ? ` · ${t("inv.c.dailyOnly", { name: i.directTo })}` : ""}</td><td className="text-right tabular-nums">{i.quantity} {i.unit}</td><td className="text-right tabular-nums">{i.expected ?? "–"}</td><td className="text-right tabular-nums">{i.variancePercent ? `${sgn(i.variancePercent)}%` : "–"}</td><td className="text-right tabular-nums">{n2(i.rate)}</td><td className="text-right tabular-nums">{n2(i.cost)}</td></tr>)}</tbody></table>
            {v.additionalCosts.length > 0 && <ul className="mt-1 text-xs text-muted-foreground">{v.additionalCosts.map((c, i) => <li key={i}>{c.category}{c.included ? "" : ` ${t("inv.c.dailyNotInCost")}`}: {n2(c.amount)}</li>)}</ul>}
          </div>
          <div>
            <h4 className="mb-1 text-xs font-semibold">{t("inv.c.destinationProduction")}</h4>
            <table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="py-1 font-medium">{t("inv.c.item")}</th><th className="text-right font-medium">{t("inv.c.dailyGoodHeader")}</th><th className="text-right font-medium">{t("inv.c.dailyRejectedHeader")}</th><th className="text-right font-medium">{t("inv.c.dailyYieldHeader")}</th><th className="text-right font-medium">{t("inv.c.dailyAllocatedHeader")}</th><th className="text-right font-medium">{t("inv.c.dailyPerUnitHeader")}</th></tr></thead>
              <tbody>{v.outputs.map((o) => <tr key={o.ingredientId} className="border-t border-border"><td className="py-1">{o.name}{o.location ? ` · ${o.location}` : ""}{o.lot ? ` · ${t("inv.c.dailyLot", { lot: o.lot })}` : ""}</td><td className="text-right tabular-nums">{o.good} {o.unit}</td><td className="text-right tabular-nums">{Number(o.rejected) > 0 ? `${o.rejected} (${o.rejectRate}%)` : "–"}</td><td className="text-right tabular-nums">{o.yieldPercent ? `${o.yieldPercent}%` : "–"}</td><td className="text-right tabular-nums">{n2(o.allocatedCost)}{o.percent && v.allocationMethod ? ` (${Number(o.percent).toFixed(1)}%)` : ""}</td><td className="text-right font-semibold tabular-nums">{n2(o.unitCost)}</td></tr>)}</tbody></table>
            <p className="mt-1 text-xs text-muted-foreground">{t("inv.c.dailyMaterialsTotal", { materials: n2(v.ingredientCost), additional: n2(v.additionalCost), total: n2(v.totalCost) })}{v.allocationMethod ? ` · ${v.allocationMethod === "QUANTITY" ? t("inv.c.dailySplitByQuantity") : t("inv.c.dailySplitByManual")}` : ""}.</p>
            {v.quality && <p className="text-xs text-muted-foreground">{t("inv.c.dailyQuality", { result: v.quality.result, grade: v.quality.grade ? ` · ${v.quality.grade}` : "", notes: v.quality.notes ? ` · ${v.quality.notes}` : "" })}</p>}
            {v.notes && <p className="text-xs text-muted-foreground">{t("inv.c.dailyNarration", { notes: v.notes })}</p>}
          </div>
        </div>
      </details>
    </li>
  );
}

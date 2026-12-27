"use client";

import { useMemo, useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBranch } from "@/hooks/use-branch";
import { csvUrl, useStockItems, useStockSummary } from "@/hooks/use-stock-journal";
import { useI18n } from "@/lib/i18n/context";
import { formatNumber } from "@/lib/format";

const first = () => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); };
const today = () => new Date().toISOString().slice(0, 10);
// Up to three decimals, but no trailing zeros: 12 stays `12`, not `12,000`.
const n = (v: string) => formatNumber(v, { decimals: 3, minDecimals: 0 });
const signed = (v: string) => (Number(v) > 0 ? "+" : "") + n(v);

// Opening, receipts, manufacturing use, manufacturing output, sales, waste, adjustments, closing: all summed from
// the stock ledger, so every closing figure equals opening plus the movements beside it.
export default function StockReportPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const [from, setFrom] = useState(first());
  const [to, setTo] = useState(today());
  const [ingredientId, setIngredientId] = useState("");
  const [kind, setKind] = useState("");
  const [location, setLocation] = useState("");
  const filters = {
    ingredientId,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
  };
  const { data: items } = useStockItems(branchId);
  const { data, isLoading, isError } = useStockSummary(branchId, filters);
  const locations = useMemo(() => [...new Set((data?.rows ?? []).map((r) => r.location).filter(Boolean))] as string[], [data]);
  const rows = (data?.rows ?? []).filter((r) => (!kind || r.kind === kind) && (!location || r.location === location));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("inv.pg.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("inv.pg.subtitle")}</p>
      </div>
      <InventoryTabs />
      <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="flex flex-col gap-1.5"><Label htmlFor="s-from">{t("inv.pg.stockReport.from")}</Label><Input id="s-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="s-to">{t("inv.pg.stockReport.to")}</Label><Input id="s-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="s-item">{t("inv.pg.stockReport.item")}</Label>
          <select id="s-item" className={selectClass} value={ingredientId} onChange={(e) => setIngredientId(e.target.value)}>
            <option value="">{t("inv.pg.stockReport.allItems")}</option>
            {(items ?? []).map((i) => (<option key={i.id} value={i.id}>{i.name}</option>))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="s-kind">{t("inv.pg.stockReport.type")}</Label>
          <select id="s-kind" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">{t("inv.pg.stockReport.rawAndFinished")}</option><option value="PURCHASED">{t("inv.pg.stockReport.rawMaterials")}</option><option value="PREPARED">{t("inv.pg.stockReport.finishedProducts")}</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="s-loc">{t("inv.pg.stockReport.location")}</Label>
          <select id="s-loc" className={selectClass} value={location} onChange={(e) => setLocation(e.target.value)}>
            <option value="">{t("inv.pg.stockReport.allLocations")}</option>
            {locations.map((l) => (<option key={l}>{l}</option>))}
          </select>
        </div>
        <div className="flex items-end"><a className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted" href={csvUrl("journal/summary.csv", branchId, filters)}>{t("inv.pg.stockReport.exportCsv")}</a></div>
      </Card>
      <Card className="overflow-x-auto p-0">
        {isLoading ? (
          <div className="flex flex-col gap-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 rounded-lg" />)}</div>
        ) : isError ? (
          <p className="p-6 text-sm text-destructive">{t("inv.pg.stockReport.loadError")}</p>
        ) : rows.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("inv.pg.stockReport.item")}</TableHead><TableHead>{t("inv.pg.stockReport.col.location")}</TableHead><TableHead className="text-right">{t("inv.pg.stockReport.col.opening")}</TableHead>
                <TableHead className="text-right">{t("inv.pg.stockReport.col.receipts")}</TableHead><TableHead className="text-right">{t("inv.pg.stockReport.col.used")}</TableHead>
                <TableHead className="text-right">{t("inv.pg.stockReport.col.produced")}</TableHead><TableHead className="text-right">{t("inv.pg.stockReport.col.sales")}</TableHead>
                <TableHead className="text-right">{t("inv.pg.stockReport.col.waste")}</TableHead><TableHead className="text-right">{t("inv.pg.stockReport.col.adjustments")}</TableHead><TableHead className="text-right">{t("inv.pg.stockReport.col.closing")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.ingredientId}>
                  <TableCell className="font-medium">{r.name} <span className="text-xs text-muted-foreground">{r.unit}</span></TableCell>
                  <TableCell className="text-muted-foreground">{r.location ?? "–"}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(r.opening)}</TableCell>
                  <TableCell className="text-right tabular-nums">{signed(r.receipts)}</TableCell>
                  <TableCell className="text-right tabular-nums">{signed(r.manufacturingUsed)}</TableCell>
                  <TableCell className="text-right tabular-nums">{signed(r.manufacturingProduced)}</TableCell>
                  <TableCell className="text-right tabular-nums">{signed(r.sales)}</TableCell>
                  <TableCell className="text-right tabular-nums">{signed(r.waste)}</TableCell>
                  <TableCell className="text-right tabular-nums">{signed(r.adjustments)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{n(r.closing)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="py-14 text-center text-sm text-muted-foreground">{t("inv.pg.stockReport.empty")}</p>
        )}
      </Card>
      {data && <p className="text-xs text-muted-foreground">{data.note}</p>}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBranch } from "@/hooks/use-branch";
import { csvUrl, usePlaces, useJournal, useJournalAdjust, useReceiveStock, useStockItems } from "@/hooks/use-stock-journal";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { useI18n } from "@/lib/i18n/context";
import { SearchSelect } from "@/components/ui/search-select";
import { stockItemOptions } from "@/components/inventory/item-combobox";

const TYPES = {
  OPENING: "inv.c.moveTypeOpening",
  RECEIPT: "inv.c.moveTypeReceipt",
  PRODUCTION_USE: "inv.c.moveTypeProductionUse",
  PRODUCTION: "inv.c.moveTypeProduction",
  CONSUMPTION: "inv.c.moveTypeConsumption",
  WASTE: "inv.c.moveTypeWaste",
  ADJUSTMENT: "inv.c.moveTypeAdjustment",
  REVERSAL: "inv.c.moveTypeReversal",
} as const;

type Mode = "receive" | "adjust" | null;

export function MovementsView() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const [ingredientId, setIngredientId] = useState("");
  const [type, setType] = useState("");
  const [locationId, setLocationId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const filters = {
    ingredientId, type, locationId,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
  };
  const { data: items } = useStockItems(branchId);
  const { data: places } = usePlaces(branchId);
  const placeName = new Map((places ?? []).map((p) => [p.id, p.name]));
  const { data, isLoading, isError } = useJournal(branchId, filters);
  const [mode, setMode] = useState<Mode>(null);
  const [item, setItem] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("");
  const [text, setText] = useState("");
  const [dir, setDir] = useState<"ADD" | "REMOVE">("REMOVE");
  const [expiry, setExpiry] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const receive = useReceiveStock(branchId);
  const adjust = useJournalAdjust(branchId);
  const chosen = items?.find((i) => i.id === item);

  const close = () => { setExpiry(""); setMode(null); setItem(""); setQty(""); setUnit(""); setText(""); setErr(null); };
  const submit = () => {
    const u = (unit || chosen?.unit) as never;
    const onError = (e: unknown) => setErr(e instanceof ApiError ? e.message : t("inv.c.couldNotSave"));
    if (mode === "receive") {
      receive.mutate({ ingredientId: item, quantity: qty, unit: u, reference: text || undefined, expiryDate: expiry ? new Date(`${expiry}T00:00:00`).toISOString() : undefined }, { onSuccess: () => { toast.success(t("inv.c.stockReceived")); close(); }, onError });
    } else {
      adjust.mutate({ ingredientId: item, direction: dir, quantity: qty, unit: u, reason: text }, { onSuccess: () => { toast.success(t("inv.c.adjustmentRecorded")); close(); }, onError });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={() => setMode("adjust")}>{t("inv.c.adjustStock")}</Button>
        <Button onClick={() => setMode("receive")}>{t("inv.c.receiveStock")}</Button>
      </div>

      <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="j-item">{t("inv.c.item")}</Label>
          <SearchSelect id="j-item" value={ingredientId} onChange={setIngredientId} placeholder={t("inv.c.allItems")}
            options={[{ value: "", label: t("inv.c.allItems") }, ...stockItemOptions(items ?? [], t)]} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="j-type">{t("inv.c.type")}</Label>
          <SearchSelect id="j-type" value={type} onChange={setType} placeholder={t("inv.c.all")}
            options={[{ value: "", label: t("inv.c.all") }, ...Object.entries(TYPES).map(([k, v]) => ({ value: k, label: t(v) }))]} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="j-place">{t("inv.c.place")}</Label>
          <SearchSelect id="j-place" value={locationId} onChange={setLocationId} placeholder={t("inv.c.allPlaces")}
            options={[{ value: "", label: t("inv.c.allPlaces") }, ...(places ?? []).map((p) => ({ value: p.id, label: p.name }))]} />
        </div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="j-from">{t("inv.c.from")}</Label><Input id="j-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="j-to">{t("inv.c.to")}</Label><Input id="j-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="flex items-end"><a className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted" href={csvUrl("journal/export.csv", branchId, filters)}>{t("inv.c.exportCsv")}</a></div>
      </Card>

      <Card className="overflow-x-auto p-0">
        {isLoading ? (
          <div className="flex flex-col gap-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 rounded-lg" />)}</div>
        ) : isError ? (
          <p className="p-6 text-sm text-destructive">{t("inv.c.couldNotLoadJournal")}</p>
        ) : data && data.items.length > 0 ? (
          <Table>
            <TableHeader><TableRow><TableHead>{t("inv.c.mvWhen")}</TableHead><TableHead>{t("inv.c.item")}</TableHead><TableHead>{t("inv.c.type")}</TableHead><TableHead className="text-right">{t("inv.c.quantity")}</TableHead><TableHead>{t("inv.c.place")}</TableHead><TableHead>{t("inv.c.by")}</TableHead><TableHead>{t("inv.c.note")}</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.items.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{new Date(m.createdAt).toLocaleString()}</TableCell>
                  <TableCell className="font-medium">{m.ingredient.name}</TableCell>
                  <TableCell><Badge variant="outline">{TYPES[m.type as keyof typeof TYPES] ? t(TYPES[m.type as keyof typeof TYPES]) : m.type}</Badge></TableCell>
                  <TableCell className={`text-right tabular-nums ${Number(m.quantity) < 0 ? "text-destructive" : ""}`}>{Number(m.quantity) > 0 ? "+" : ""}{m.quantity} {m.ingredient.unit}</TableCell>
                  <TableCell className="text-muted-foreground">{m.locationId ? (placeName.get(m.locationId) ?? t("inv.c.placeRemoved")) : "–"}</TableCell>
                  <TableCell className="text-muted-foreground">{m.createdBy.name}{m.deviceId ? ` (${m.deviceId})` : ""}</TableCell>
                  <TableCell className="max-w-64 truncate text-muted-foreground" title={m.note ?? ""}>{m.note}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="py-14 text-center text-sm text-muted-foreground">{t("inv.c.noMovements")}</p>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">{t("inv.c.movementsFooter")}</p>

      <Dialog open={!!mode} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{mode === "receive" ? t("inv.c.receiveStock") : t("inv.c.adjustStock")}</DialogTitle>
            <DialogDescription>{mode === "receive" ? t("inv.c.receiveStockDescription") : t("inv.c.adjustStockDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <SearchSelect aria-label={t("inv.c.item")} value={item} onChange={(v) => { setItem(v); setUnit(""); }} placeholder={t("inv.c.searchItems")} emptyText={t("inv.c.noItemMatches")} options={stockItemOptions(items ?? [], t)} />
            {mode === "adjust" && (
              <SearchSelect aria-label={t("inv.c.direction")} value={dir} onChange={(v) => v && setDir(v as "ADD" | "REMOVE")} options={[{ value: "REMOVE", label: t("inv.c.removeFromStock") }, { value: "ADD", label: t("inv.c.addToStock") }]} />
            )}
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <Input aria-label={t("inv.c.quantity")} inputMode="decimal" placeholder={t("inv.c.quantity")} value={qty} onChange={(e) => setQty(e.target.value)} />
              <SearchSelect aria-label={t("inv.c.unit")} value={unit || chosen?.unit || ""} onChange={(v) => v && setUnit(v)} placeholder={t("inv.c.unit")} disabled={!chosen} options={(chosen?.units ?? []).map((u) => ({ value: u, label: u }))} />
            </div>
            <Input aria-label={mode === "receive" ? t("inv.c.supplierOrInvoiceRef") : t("inv.c.reason")} placeholder={mode === "receive" ? t("inv.c.supplierOrInvoiceRefPlaceholder") : t("inv.c.reasonRequiredPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} />
            {mode === "receive" && (
              <label className="flex flex-col gap-1.5 text-sm">{t("inv.c.useByOptional")}<Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
            )}
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>{t("inv.c.cancel")}</Button>
            <Button disabled={!item || !qty || (mode === "adjust" && text.trim().length < 3) || receive.isPending || adjust.isPending} onClick={submit}>{t("inv.c.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

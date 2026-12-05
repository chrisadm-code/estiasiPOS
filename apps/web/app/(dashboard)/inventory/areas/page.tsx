"use client";

import type { IngredientUnit } from "@estiasipos-restaurant/types";
import { useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranch } from "@/hooks/use-branch";
import { usePlaceActions, usePlaceMatrix, usePlaceTransfers, useStockItems } from "@/hooks/use-stock-journal";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { STORAGE_AREAS } from "@/lib/restaurant-stock";
import { toast } from "@/lib/toast";

export default function AreasPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const { data, isLoading, isError } = usePlaceMatrix(branchId);
  const { data: log } = usePlaceTransfers(branchId);
  const { data: stockItems } = useStockItems(branchId);
  const act = usePlaceActions(branchId);
  const [name, setName] = useState("");
  const [moving, setMoving] = useState(false);
  const [item, setItem] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("inv.pg.areas.failGeneric"));
  const places = data?.locations ?? [];
  const chosen = stockItems?.find((s) => s.id === item);
  const missing = STORAGE_AREAS.filter((a) => !places.some((p) => p.name === a));

  const move = () => {
    setErr(null);
    act.transfer.mutate({ ingredientId: item, fromLocationId: from || null, toLocationId: to, quantity: qty.trim(), unit: (unit || chosen?.unit) as IngredientUnit }, {
      onSuccess: () => { toast.success(t("inv.pg.areas.moved")); setMoving(false); setQty(""); },
      onError: (e) => setErr(e instanceof ApiError ? e.message : t("inv.pg.areas.failMove")),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("inv.pg.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("inv.pg.subtitle")}</p>
        </div>
        <Button disabled={places.length < 2} onClick={() => setMoving(true)}>{t("inv.pg.areas.moveStock")}</Button>
      </div>
      <InventoryTabs />

      <Card className="flex flex-col gap-3 p-4">
        <p className="text-sm font-medium">{t("inv.pg.areas.placesTitle")}</p>
        <div className="flex flex-wrap gap-2">
          {places.map((p) => (<Badge key={p.id} variant="outline" className="text-sm">{p.name}</Badge>))}
          {places.length === 0 && <span className="text-sm text-muted-foreground">{t("inv.pg.areas.empty")}</span>}
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) act.create.mutate(name.trim(), { onSuccess: () => setName(""), onError: fail }); }}>
          <Input aria-label={t("inv.pg.areas.newPlace")} list="place-list" className="max-w-56" placeholder={t("inv.pg.areas.addPlacePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
          <datalist id="place-list">{missing.map((a) => (<option key={a} value={a} />))}</datalist>
          <Button type="submit" size="sm" variant="outline" disabled={!name.trim() || act.create.isPending}>{t("inv.pg.areas.addPlace")}</Button>
        </form>
        <p className="text-xs text-muted-foreground">{t("inv.pg.areas.explain")}</p>
      </Card>

      {isLoading ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : isError ? (
        <Card className="p-6 text-sm text-destructive">{t("inv.pg.areas.loadError")}</Card>
      ) : data && places.length > 0 ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="px-3 py-2 font-medium">{t("inv.pg.areas.col.item")}</th><th className="px-3 py-2 text-right font-medium">{t("inv.pg.areas.col.total")}</th>{places.map((p) => (<th key={p.id} className="px-3 py-2 text-right font-medium">{p.name}</th>))}<th className="px-3 py-2 text-right font-medium">{t("inv.pg.areas.col.unassigned")}</th></tr></thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 font-medium">{i.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{i.total} <span className="text-muted-foreground">{i.unit}</span></td>
                  {places.map((p) => (<td key={p.id} className="px-3 py-2 text-right tabular-nums">{Number(i.levels[p.id]) ? i.levels[p.id] : <span className="text-muted-foreground">–</span>}</td>))}
                  <td className={`px-3 py-2 text-right tabular-nums ${i.needsRecount ? "font-semibold text-destructive" : ""}`}>{i.needsRecount ? t("inv.pg.areas.recount") : Number(i.unassigned) ? i.unassigned : <span className="text-muted-foreground">–</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      {log && log.length > 0 && (
        <section aria-label={t("inv.pg.areas.recentMoves")} className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">{t("inv.pg.areas.recentMoves")}</h2>
          <Card className="p-0"><ul className="divide-y divide-border text-sm">
            {log.map((m) => (<li key={m.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5"><span><span className="font-medium">{m.item?.name}</span> {m.from} → {m.to}</span><span className="text-muted-foreground tabular-nums">{m.quantity} {m.item?.unit} · {m.by} · {new Date(m.createdAt).toLocaleString()}</span></li>))}
          </ul></Card>
        </section>
      )}

      <Dialog open={moving} onOpenChange={setMoving}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("inv.pg.areas.move.title")}</DialogTitle><DialogDescription>{t("inv.pg.areas.move.description")}</DialogDescription></DialogHeader>
          <div className="flex flex-col gap-3">
            <select aria-label={t("inv.pg.areas.move.itemAria")} className={selectClass} value={item} onChange={(e) => { setItem(e.target.value); setUnit(""); }}><option value="">{t("inv.pg.areas.move.itemPlaceholder")}</option>{(stockItems ?? []).map((s) => (<option key={s.id} value={s.id}>{s.name}</option>))}</select>
            <div className="grid grid-cols-2 gap-2">
              <select aria-label={t("inv.pg.areas.move.fromAria")} className={selectClass} value={from} onChange={(e) => setFrom(e.target.value)}><option value="">{t("inv.pg.areas.col.unassigned")}</option>{places.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}</select>
              <select aria-label={t("inv.pg.areas.move.toAria")} className={selectClass} value={to} onChange={(e) => setTo(e.target.value)}><option value="">{t("inv.pg.areas.move.toPlaceholder")}</option>{places.filter((p) => p.id !== from).map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}</select>
            </div>
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <Input aria-label={t("inv.pg.areas.move.quantityAria")} inputMode="decimal" placeholder={t("inv.pg.areas.move.quantityPlaceholder")} value={qty} onChange={(e) => setQty(e.target.value)} />
              <select aria-label={t("inv.pg.areas.move.unitAria")} className={selectClass} value={unit || chosen?.unit || ""} onChange={(e) => setUnit(e.target.value)}>{(chosen?.units ?? []).map((u) => (<option key={u}>{u}</option>))}</select>
            </div>
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setMoving(false)}>{t("common.cancel")}</Button><Button disabled={!item || !to || !qty.trim() || act.transfer.isPending} onClick={move}>{t("inv.pg.areas.move.submit")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";

import { generateTableNumbers, TABLE_SHAPES, type TableShape } from "@estiasipos-restaurant/types";
import { useState } from "react";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type RestaurantTable, useBulkCreateTables, useBulkDeleteTables, useBulkUpdateTables } from "@/hooks/use-tables";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { toast } from "@/lib/toast";

export const SHAPE_LABEL: Record<TableShape, string> = {
  square: "Square", round: "Round", rect: "Rectangle", booth: "Booth", counter: "Counter / bar seat", other: "Other",
};

const SHAPE_LABEL_KEY: Record<TableShape, string> = {
  square: "tables.shapeSquare", round: "tables.shapeRound", rect: "tables.shapeRect", booth: "tables.shapeBooth", counter: "tables.shapeCounter", other: "tables.shapeOther",
};

const SIZE: Record<TableShape, [number, number]> = {
  square: [80, 80], round: [80, 80], rect: [120, 70], booth: [140, 70], counter: [60, 40], other: [80, 80],
};

/** Create several tables at once: numbering pattern, seats, shape, size, a grid, and a preview before saving. */
export function CreateTablesDialog({ branchId, floorId, floorName, existing }: { branchId: string | null; floorId: string; floorName: string; existing: string[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [prefix, setPrefix] = useState("T");
  const [start, setStart] = useState("1");
  const [count, setCount] = useState("6");
  const [pad, setPad] = useState("0");
  const [seats, setSeats] = useState("4");
  const [shape, setShape] = useState<TableShape>("square");
  const [cols, setCols] = useState("5");
  const [error, setError] = useState<string | null>(null);
  const create = useBulkCreateTables(branchId);

  const n = Math.min(100, Math.max(0, Number(count) || 0));
  const numbers = n > 0 ? generateTableNumbers(prefix, Number(start) || 0, n, Number(pad) || 0) : [];
  const clashes = numbers.filter((x) => existing.includes(x));
  const [w, h] = SIZE[shape];

  const save = () => {
    setError(null);
    create.mutate(
      { floorId, numbers, capacity: Number(seats) || 2, shape, width: w, height: h, columns: Number(cols) || 5 },
      {
        onSuccess: () => { toast.success(t("tables.tablesAddedToFloorToast", { count: numbers.length, floor: floorName })); setOpen(false); },
        onError: (e) => setError(e instanceof ApiError ? e.message : t("tables.couldNotCreateTables")),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">{t("tables.createSeveralTables")}</Button>} />
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("tables.createSeveralTables")}</DialogTitle>
          <DialogDescription>{t("tables.addedToFloor", { floor: floorName })}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5"><Label htmlFor="bt-prefix">{t("tables.nameStartsWith")}</Label><Input id="bt-prefix" value={prefix} onChange={(e) => setPrefix(e.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="bt-start">{t("tables.firstNumber")}</Label><Input id="bt-start" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="bt-count">{t("tables.howMany")}</Label><Input id="bt-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="bt-pad">{t("tables.digits")}</Label><Input id="bt-pad" inputMode="numeric" value={pad} onChange={(e) => setPad(e.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="bt-seats">{t("tables.seatsEach")}</Label><Input id="bt-seats" inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="bt-cols">{t("tables.tablesPerRow")}</Label><Input id="bt-cols" inputMode="numeric" value={cols} onChange={(e) => setCols(e.target.value)} /></div>
          <div className="col-span-2 flex flex-col gap-1.5"><Label htmlFor="bt-shape">{t("tables.shape")}</Label>
            <select id="bt-shape" className={selectClass} value={shape} onChange={(e) => setShape(e.target.value as TableShape)}>
              {TABLE_SHAPES.map((s) => (<option key={s} value={s}>{t(SHAPE_LABEL_KEY[s])}</option>))}
            </select></div>
        </div>
        <div aria-label={t("tables.preview")}>
          <p className="mb-1 text-xs font-medium text-muted-foreground">{t("tables.previewCount", { count: numbers.length })}</p>
          <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
            {numbers.map((x) => (<span key={x} className={`rounded-md border px-2 py-1 text-xs ${existing.includes(x) ? "border-destructive text-destructive" : "border-border"}`}>{x}{existing.includes(x) ? ` ${t("tables.exists")}` : ""}</span>))}
          </div>
          {clashes.length > 0 && <p role="alert" className="mt-2 text-sm text-destructive">{t("tables.clashWarning", { names: clashes.join(", ") })}</p>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button disabled={numbers.length === 0 || clashes.length > 0 || create.isPending} onClick={save}>{create.isPending ? t("tables.creating") : t("tables.createNTables", { count: numbers.length })}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A plain list with checkboxes: the reliable way to change many tables on a small screen. */
export function ManageTablesDialog({ branchId, tables, floorName }: { branchId: string | null; tables: RestaurantTable[]; floorName: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [seats, setSeats] = useState("");
  const [shape, setShape] = useState<"" | TableShape>("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = useBulkUpdateTables(branchId);
  const del = useBulkDeleteTables(branchId);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : t("tables.couldNotSave"));

  const apply = () => {
    setError(null);
    update.mutate({ ids: picked, capacity: seats ? Number(seats) : undefined, shape: shape || undefined }, { onSuccess: () => { toast.success(t("tables.tablesUpdatedToast")); setSeats(""); setShape(""); }, onError: fail });
  };
  const remove = () => {
    setError(null);
    del.mutate(picked, { onSuccess: () => { toast.success(t("tables.tablesDeletedToast")); setPicked([]); setConfirmDelete(false); }, onError: (e) => { fail(e); setConfirmDelete(false); } });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">{t("tables.editSeveralTables")}</Button>} />
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{t("tables.editSeveralTables")}</DialogTitle><DialogDescription>{t("tables.tickTablesToChange", { floor: floorName })}</DialogDescription></DialogHeader>
        <div className="flex items-center justify-between text-sm">
          <button type="button" className="underline" onClick={() => setPicked(picked.length === tables.length ? [] : tables.map((tb) => tb.id))}>{picked.length === tables.length ? t("tables.clearSelection") : t("tables.selectAll")}</button>
          <span className="text-muted-foreground">{t("tables.selectedCount", { count: picked.length })}</span>
        </div>
        <ul className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto">
          {tables.map((tb) => (
            <li key={tb.id}>
              <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm">
                <input type="checkbox" checked={picked.includes(tb.id)} onChange={() => toggle(tb.id)} />
                <span className="font-medium">{tb.number}</span>
                <span className="text-muted-foreground">{t("tables.seatsLabel", { count: tb.capacity })} · {SHAPE_LABEL_KEY[(tb.shape as TableShape) ?? "square"] ? t(SHAPE_LABEL_KEY[(tb.shape as TableShape) ?? "square"]) : tb.shape}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5"><Label htmlFor="mt-seats">{t("tables.seats")}</Label><Input id="mt-seats" inputMode="numeric" placeholder={t("tables.leaveAsIs")} value={seats} onChange={(e) => setSeats(e.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="mt-shape">{t("tables.shape")}</Label>
            <select id="mt-shape" className={selectClass} value={shape} onChange={(e) => setShape(e.target.value as "" | TableShape)}><option value="">{t("tables.leaveAsIs")}</option>{TABLE_SHAPES.map((s) => (<option key={s} value={s}>{t(SHAPE_LABEL_KEY[s])}</option>))}</select></div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2 sm:justify-between">
          {confirmDelete ? (
            <div className="flex items-center gap-2"><span className="text-sm">{t("tables.deleteNTables", { count: picked.length })}</span><Button variant="destructive" size="sm" onClick={remove} disabled={del.isPending}>{t("tables.yesDelete")}</Button><Button variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>{t("tables.no")}</Button></div>
          ) : (
            <Button variant="destructive" disabled={picked.length === 0} onClick={() => setConfirmDelete(true)}>{t("tables.deleteSelected")}</Button>
          )}
          <Button disabled={picked.length === 0 || (!seats && !shape) || update.isPending} onClick={apply}>{t("tables.applyChanges")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

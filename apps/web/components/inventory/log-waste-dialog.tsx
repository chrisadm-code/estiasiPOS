"use client";

import type { IngredientUnit, WasteReason } from "@estiasipos-restaurant/types";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { useCreateWaste, useProductionEntries, useStockItems } from "@/hooks/use-stock-journal";
import { api, ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { useI18n } from "@/lib/i18n/context";

/**
 * Waste reasons with their i18n keys. Kept as `label` + `labelKey` so existing importers (the waste page) that read
 * a plain string still work: the page renders the English `label`, while in-scope components call t(labelKey).
 */
export const WASTE_REASONS: { value: WasteReason; label: string; labelKey: string }[] = [
  { value: "SPOILED", label: "Spoiled", labelKey: "inv.c.wasteReasonSpoiled" },
  { value: "EXPIRED", label: "Expired", labelKey: "inv.c.wasteReasonExpired" },
  { value: "OVER_PRODUCTION", label: "Over-prepared", labelKey: "inv.c.wasteReasonOverProduction" },
  { value: "DAMAGED", label: "Dropped / damaged", labelKey: "inv.c.wasteReasonDamaged" },
  { value: "RETURNED_PLATE", label: "Returned / plate waste", labelKey: "inv.c.wasteReasonReturnedPlate" },
  { value: "PREP_TRIM", label: "Preparation trim", labelKey: "inv.c.wasteReasonPrepTrim" },
  { value: "STORAGE_TEMPERATURE", label: "Temperature / storage issue", labelKey: "inv.c.wasteReasonStorageTemperature" },
  { value: "PREP_ERROR", label: "Prep error", labelKey: "inv.c.wasteReasonPrepError" },
  { value: "OTHER", label: "Other", labelKey: "inv.c.wasteReasonOther" },
];

/** Key for a waste reason, so callers can translate it at the boundary. */
export function wasteReasonKey(value: WasteReason | string): string | undefined {
  return WASTE_REASONS.find((r) => r.value === value)?.labelKey;
}

const SHIFTS = ["Morning", "Afternoon", "Evening", "Night"];
const SHIFT_KEYS: Record<string, string> = {
  Morning: "inv.c.shiftMorning",
  Afternoon: "inv.c.shiftAfternoon",
  Evening: "inv.c.shiftEvening",
  Night: "inv.c.shiftNight",
};

// Built for service time: item, quantity, reason, one tap. The only extra choice is whether the loss is
// already inside a production entry, so the same food is never taken off stock twice.
export function LogWasteDialog({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [item, setItem] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("");
  const [reason, setReason] = useState<WasteReason>("SPOILED");
  const [shift, setShift] = useState("");
  const [note, setNote] = useState("");
  const [inProd, setInProd] = useState(false);
  const [prodId, setProdId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const { data: items } = useStockItems(branchId);
  const { data: entries } = useProductionEntries(branchId, { status: "POSTED" });
  const create = useCreateWaste(branchId);
  const chosen = items?.find((i) => i.id === item);
  const candidates = (entries ?? []).filter((e) => e.lines.some((l) => l.ingredientId === item));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    // The photo is optional: if it cannot be uploaded the waste is still recorded, without it.
    let photoUrl: string | undefined;
    if (photo) {
      setUploading(true);
      try {
        photoUrl = (await api.upload<{ url: string }>(`/inventory/waste/photo?branchId=${branchId}`, photo)).url;
      } catch {
        toast.error(t("inv.c.photoUploadFailed"));
      }
      setUploading(false);
    }
    create.mutate(
      {
        ingredientId: item, quantity: qty, unit: (unit || chosen?.unit) as IngredientUnit, reason,
        shift: shift || undefined, note: note || undefined, photoUrl,
        includedInProduction: inProd, productionEntryId: inProd ? prodId : undefined,
        idempotencyKey: `web-${crypto.randomUUID()}`,
      },
      {
        onSuccess: (r) => {
          toast.success(r.status === "PENDING_APPROVAL" ? t("inv.c.wasteRecordedPending") : t("inv.c.wasteRecorded"));
          setOpen(false); setPhoto(null); setItem(""); setQty(""); setNote(""); setInProd(false); setProdId("");
        },
        onError: (er) => setErr(er instanceof ApiError ? er.message : t("inv.c.couldNotRecord")),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button>{t("inv.c.recordWaste")}</Button>} />
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-3">
          <DialogHeader><DialogTitle>{t("inv.c.recordFoodWaste")}</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="w-item">{t("inv.c.item")}</Label>
            <select id="w-item" className={selectClass} value={item} onChange={(e) => { setItem(e.target.value); setUnit(""); setProdId(""); }} required>
              <option value="">{t("inv.c.choose")}</option>
              <optgroup label={t("inv.c.finishedFood")}>{(items ?? []).filter((i) => i.kind === "PREPARED").map((i) => (<option key={i.id} value={i.id}>{i.name}</option>))}</optgroup>
              <optgroup label={t("inv.c.ingredients")}>{(items ?? []).filter((i) => i.kind === "PURCHASED").map((i) => (<option key={i.id} value={i.id}>{i.name}</option>))}</optgroup>
            </select>
          </div>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <div className="flex flex-col gap-1.5"><Label htmlFor="w-qty">{t("inv.c.quantity")}</Label><Input id="w-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} required /></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="w-unit">{t("inv.c.unit")}</Label>
              <select id="w-unit" className={selectClass} value={unit || chosen?.unit || ""} onChange={(e) => setUnit(e.target.value)}>{(chosen?.units ?? []).map((u) => (<option key={u}>{u}</option>))}</select></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5"><Label htmlFor="w-reason">{t("inv.c.reason")}</Label>
              <select id="w-reason" className={selectClass} value={reason} onChange={(e) => setReason(e.target.value as WasteReason)}>{WASTE_REASONS.map((r) => (<option key={r.value} value={r.value}>{t(r.labelKey)}</option>))}</select></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="w-shift">{t("inv.c.shift")}</Label>
              <select id="w-shift" className={selectClass} value={shift} onChange={(e) => setShift(e.target.value)}><option value="">{t("inv.c.none")}</option>{SHIFTS.map((s) => (<option key={s}>{s}</option>))}</select></div>
          </div>
          <Input aria-label={t("inv.c.note")} placeholder={reason === "OTHER" ? t("inv.c.whatHappenedRequired") : t("inv.c.noteOptional")} value={note} onChange={(e) => setNote(e.target.value)} />
          <label className="flex flex-col gap-1.5 text-sm">{t("inv.c.photoOptional")}<input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label>
          <fieldset className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-xs font-medium text-muted-foreground">{t("inv.c.wasteInProductionLegend")}</legend>
            <label className="flex items-center gap-2 text-sm"><input type="radio" checked={!inProd} onChange={() => setInProd(false)} /> {t("inv.c.wasteNotInProduction")}</label>
            <label className="flex items-center gap-2 text-sm"><input type="radio" checked={inProd} onChange={() => setInProd(true)} /> {t("inv.c.wasteInProductionYes")}</label>
            {inProd && (
              <select aria-label={t("inv.c.productionEntry")} className={selectClass} value={prodId} onChange={(e) => setProdId(e.target.value)} required>
                <option value="">{t("inv.c.chooseProductionEntry")}</option>
                {candidates.map((c) => (<option key={c.id} value={c.id}>{c.entryNo} · {new Date(c.producedAt).toLocaleDateString()}</option>))}
              </select>
            )}
          </fieldset>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          <DialogFooter><Button type="submit" disabled={create.isPending || uploading || !item}>{create.isPending || uploading ? t("inv.c.saving") : t("inv.c.recordWaste")}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

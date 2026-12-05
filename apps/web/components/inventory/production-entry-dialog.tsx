"use client";

import type { IngredientUnit } from "@estiasipos-restaurant/types";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  type PreviewLine,
  type ProductionEntry,
  usePreviewProduction,
  useProductionAction,
  useSaveProduction,
  useStockItems,
  useSuggestions,
} from "@/hooks/use-stock-journal";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { useI18n } from "@/lib/i18n/context";

interface Row {
  key: number;
  ingredientId: string;
  quantity: string;
  unit: IngredientUnit | "";
  hint?: string;
}

const SHIFTS = ["Morning", "Afternoon", "Evening", "Night"];
let rowKey = 1;
const blank = (over: Partial<Row> = {}): Row => ({ key: rowKey++, ingredientId: "", quantity: "", unit: "", ...over });

export const selectClass =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";

function fromEntry(e: ProductionEntry | undefined, role: "INPUT" | "OUTPUT"): Row[] {
  const rows = (e?.lines ?? [])
    .filter((l) => l.role === role)
    .map((l) => blank({ ingredientId: l.ingredientId, quantity: l.enteredQuantity, unit: l.enteredUnit }));
  return rows.length ? rows : [blank()];
}

// Guided "New production entry". Staff type what was really used and what really came out. Nothing here
// is calculated from a recipe, and nothing here shows a cost.
export function ProductionEntryDialog({
  branchId,
  open,
  onOpenChange,
  correcting,
}: {
  branchId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** A posted entry being replaced: starts from its numbers and asks for a reason. */
  correcting?: ProductionEntry;
}) {
  const { t } = useI18n();
  const { data: items } = useStockItems(branchId);
  const raw = useMemo(() => items ?? [], [items]);
  const products = useMemo(() => (items ?? []).filter((i) => i.kind === "PREPARED"), [items]);
  const [step, setStep] = useState<"form" | "review">("form");
  const [inputs, setInputs] = useState<Row[]>(() => fromEntry(correcting, "INPUT"));
  const [outputs, setOutputs] = useState<Row[]>(() => fromEntry(correcting, "OUTPUT"));
  const [shift, setShift] = useState(correcting?.shift ?? "");
  const [location, setLocation] = useState(correcting?.location ?? "");
  const [batchRef, setBatchRef] = useState(correcting?.batchRef ?? "");
  const [notes, setNotes] = useState(correcting?.notes ?? "");
  const [producedAt, setProducedAt] = useState(() => toLocalInput(correcting ? new Date(correcting.producedAt) : new Date()));
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<{ lines: PreviewLine[]; canPost: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const previewMut = usePreviewProduction(branchId);
  const save = useSaveProduction(branchId);
  const action = useProductionAction(branchId);
  const firstProduct = outputs[0]?.ingredientId ?? "";
  const { data: suggestions } = useSuggestions(branchId, firstProduct);

  const byId = new Map((items ?? []).map((i) => [i.id, i]));
  const setRow = (set: typeof setInputs, key: number, patch: Partial<Row>) =>
    set((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const pick = (set: typeof setInputs, key: number, id: string) =>
    setRow(set, key, { ingredientId: id, unit: byId.get(id)?.unit ?? "" });

  const clean = (rows: Row[]) =>
    rows.filter((r) => r.ingredientId || r.quantity).map((r) => ({ ingredientId: r.ingredientId, quantity: r.quantity.trim(), unit: r.unit as IngredientUnit }));
  const problem = () => {
    const i = clean(inputs);
    const o = clean(outputs);
    if (!o.length || o.some((l) => !l.ingredientId)) return t("inv.c.peChooseFinished");
    if (!i.length || i.some((l) => !l.ingredientId)) return t("inv.c.peAddIngredients");
    if ([...i, ...o].some((l) => !l.quantity || !(Number(l.quantity) > 0))) return t("inv.c.peTypeQuantities");
    if (correcting && reason.trim().length < 3) return t("inv.c.peSayWhyCorrected");
    return null;
  };
  const payload = () => ({
    producedAt: new Date(producedAt),
    shift: shift || undefined,
    location: location || undefined,
    batchRef: batchRef || undefined,
    notes: notes || undefined,
    inputs: clean(inputs),
    outputs: clean(outputs),
  });
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : t("inv.c.peCouldNotSave"));

  const review = () => {
    const p = problem();
    if (p) return setError(p);
    setError(null);
    const { inputs: i, outputs: o } = payload();
    previewMut.mutate({ inputs: i, outputs: o }, { onSuccess: (r) => { setPreview(r); setStep("review"); }, onError: fail });
  };

  const done = (msg: string) => { toast.success(msg); onOpenChange(false); };
  const post = () => {
    setError(null);
    if (correcting) {
      action.mutate({ id: correcting.id, action: "correct", body: { ...payload(), reason } }, { onSuccess: () => done(t("inv.c.peCorrectedToast")), onError: fail });
    } else {
      save.mutate({ ...payload(), idempotencyKey: `web-${crypto.randomUUID()}`, post: true }, { onSuccess: () => done(t("inv.c.peProductionPosted")), onError: fail });
    }
  };
  const draft = () => save.mutate({ ...payload(), post: false }, { onSuccess: () => done(t("inv.c.peSavedDraft")), onError: fail });
  const busy = save.isPending || action.isPending || previewMut.isPending;

  const lineRow = (set: typeof setInputs, rows: Row[], r: Row, list: typeof raw, label: string) => {
    const unitOptions = byId.get(r.ingredientId)?.units ?? [];
    return (
      <div key={r.key} className="grid grid-cols-[1fr_5.5rem_2rem] items-center gap-2 rounded-lg border border-border p-2 sm:grid-cols-[1fr_6.5rem_5.5rem_2rem] sm:border-0 sm:p-0">
        <select aria-label={t("inv.c.peItemAria", { label })} className={`${selectClass} col-span-3 sm:col-span-1`} value={r.ingredientId} onChange={(e) => pick(set, r.key, e.target.value)}>
          <option value="">{t("inv.c.choose")}</option>
          {list.map((i) => (<option key={i.id} value={i.id}>{i.name}</option>))}
        </select>
        <Input aria-label={t("inv.c.peQuantityAria", { label })} className="col-span-1" inputMode="decimal" placeholder={r.hint ? t("inv.c.peLastHint", { hint: r.hint }) : t("inv.c.qty")} value={r.quantity} onChange={(e) => setRow(set, r.key, { quantity: e.target.value })} />
        <select aria-label={t("inv.c.peUnitAria", { label })} className={selectClass} value={r.unit} onChange={(e) => setRow(set, r.key, { unit: e.target.value as IngredientUnit })}>
          {unitOptions.map((u) => (<option key={u} value={u}>{u}</option>))}
        </select>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("inv.c.peRemoveRowAria", { label })} disabled={rows.length === 1} onClick={() => set(rows.filter((x) => x.key !== r.key))}>×</Button>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{correcting ? t("inv.c.peCorrectTitle", { number: correcting.entryNo }) : t("inv.c.peNewTitle")}</DialogTitle>
          <DialogDescription>
            {t("inv.c.peDescription")}
          </DialogDescription>
        </DialogHeader>

        {step === "form" ? (
          <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-2" aria-label={t("inv.c.peFinishedProductSection")}>
              <Label>{t("inv.c.peMadeLabel")}</Label>
              {outputs.map((r) => lineRow(setOutputs, outputs, r, products, t("inv.c.peFinishedProductLabel")))}
              {products.length === 0 && (
                <p className="text-xs text-muted-foreground">{t("inv.c.peNoFinishedProducts")}</p>
              )}
              <div><Button type="button" variant="ghost" size="sm" onClick={() => setOutputs([...outputs, blank()])}>{t("inv.c.peAnotherFinishedProduct")}</Button></div>
            </section>

            <section className="flex flex-col gap-2" aria-label={t("inv.c.peIngredientsUsedSection")}>
              <div className="flex items-center justify-between">
                <Label>{t("inv.c.peUsedLabel")}</Label>
                {!!suggestions?.length && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setInputs(suggestions.map((s) => blank({ ingredientId: s.ingredientId, unit: s.unit, hint: `${s.lastQuantity} ${s.unit}` })))}>
                    {t("inv.c.peListLastTime")}
                  </Button>
                )}
              </div>
              {inputs.map((r) => lineRow(setInputs, inputs, r, raw, t("inv.c.peIngredientLabel")))}
              <div><Button type="button" variant="ghost" size="sm" onClick={() => setInputs([...inputs, blank()])}>{t("inv.c.peAddIngredient")}</Button></div>
              {!!suggestions?.length && <p className="text-xs text-muted-foreground">{t("inv.c.peSuggestionsHelp")}</p>}
            </section>

            <section className="grid grid-cols-2 gap-3" aria-label={t("inv.c.peDetailsSection")}>
              <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
                <Label htmlFor="p-when">{t("inv.c.dateAndTime")}</Label>
                <Input id="p-when" type="datetime-local" value={producedAt} onChange={(e) => setProducedAt(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-shift">{t("inv.c.shift")}</Label>
                <select id="p-shift" className={selectClass} value={shift} onChange={(e) => setShift(e.target.value)}>
                  <option value="">{t("inv.c.none")}</option>
                  {SHIFTS.map((s) => (<option key={s}>{s}</option>))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-loc">{t("inv.c.kitchenLocation")}</Label>
                <Input id="p-loc" value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t("inv.c.mainKitchenPlaceholder")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="p-ref">{t("inv.c.batchNumberOptional")}</Label>
                <Input id="p-ref" value={batchRef} onChange={(e) => setBatchRef(e.target.value)} />
              </div>
              <div className="col-span-2 flex flex-col gap-1.5">
                <Label htmlFor="p-notes">{t("inv.c.notesOptional")}</Label>
                <Textarea id="p-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
              </div>
              {correcting && (
                <div className="col-span-2 flex flex-col gap-1.5">
                  <Label htmlFor="p-reason">{t("inv.c.peWhyCorrected")}</Label>
                  <Input id="p-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                </div>
              )}
            </section>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t("inv.c.cancel")}</Button>
              <Button type="button" onClick={review} disabled={busy}>{busy ? t("inv.c.peChecking") : t("inv.c.peReview")}</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-sm font-medium">{t("inv.c.peReviewHelp")}</p>
            <ReviewTable title={t("inv.c.peWillBeTakenOut")} lines={preview?.lines.filter((l) => l.role === "INPUT") ?? []} sign="-" />
            <ReviewTable title={t("inv.c.peWillBeAdded")} lines={preview?.lines.filter((l) => l.role === "OUTPUT") ?? []} sign="+" />
            {preview && !preview.canPost && (
              <p role="alert" className="text-sm text-destructive">{t("inv.c.peNotEnoughStock")}</p>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter className="gap-2 sm:justify-between">
              <Button type="button" variant="outline" onClick={() => setStep("form")}>{t("inv.c.back")}</Button>
              <div className="flex gap-2">
                {!correcting && <Button type="button" variant="outline" onClick={draft} disabled={busy}>{t("inv.c.saveDraft")}</Button>}
                <Button type="button" onClick={post} disabled={busy || !preview?.canPost}>{busy ? t("inv.c.posting") : correcting ? t("inv.c.peReverseAndPost") : t("inv.c.post")}</Button>
              </div>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReviewTable({ title, lines, sign }: { title: string; lines: PreviewLine[]; sign: "+" | "-" }) {
  const { t } = useI18n();
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-medium">{t("inv.c.item")}</th><th className="text-right font-medium">{t("inv.c.quantity")}</th><th className="text-right font-medium">{t("inv.c.peNow")}</th><th className="text-right font-medium">{t("inv.c.peAfter")}</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.ingredientId} className="border-t border-border">
              <td className="py-1.5">{l.name}</td>
              <td className="text-right tabular-nums">{sign}{l.quantity} {l.unit}{l.entered !== `${l.quantity} ${l.unit}` ? <span className="block text-xs text-muted-foreground">{t("inv.c.peTyped", { value: l.entered })}</span> : null}</td>
              <td className="text-right tabular-nums text-muted-foreground">{l.balanceBefore}</td>
              <td className={`text-right tabular-nums ${l.short ? "font-semibold text-destructive" : ""}`}>{l.balanceAfter}{l.short ? ` ${t("inv.c.peShortBy", { amount: l.short })}` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

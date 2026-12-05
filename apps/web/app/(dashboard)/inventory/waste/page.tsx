"use client";

import { useState } from "react";
import { InventoryTabs } from "@/components/inventory/inventory-tabs";
import { LogWasteDialog, WASTE_REASONS } from "@/components/inventory/log-waste-dialog";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { hasPermission, useCurrentUser } from "@/hooks/use-auth";
import { useBranch } from "@/hooks/use-branch";
import { csvUrl, usePrintWasteSlip, useStockItems, useWasteAction, useWasteEntries, useWasteReport, type WasteEntry } from "@/hooks/use-stock-journal";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { toast } from "@/lib/toast";

const days = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

const STATUS_KEY: Record<WasteEntry["status"], string> = {
  POSTED: "inv.pg.waste.status.posted",
  PENDING_APPROVAL: "inv.pg.waste.status.pending",
  REJECTED: "inv.pg.waste.status.rejected",
  REVERSED: "inv.pg.waste.status.reversed",
};

export default function WastePage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const { data: me } = useCurrentUser();
  const canReview = hasPermission(me?.user, "production.void");
  const [from, setFrom] = useState(days(7));
  const [to, setTo] = useState(days(0));
  const [ingredientId, setIngredientId] = useState("");
  const [reason, setReason] = useState("");
  const [shift, setShift] = useState("");
  const [kind, setKind] = useState("");
  const filters = { from: new Date(`${from}T00:00:00`).toISOString(), to: new Date(`${to}T23:59:59.999`).toISOString(), ingredientId, reason, shift, kind };
  const { data: items } = useStockItems(branchId);
  const { data: entries, isLoading, isError } = useWasteEntries(branchId, filters);
  const { data: report } = useWasteReport(branchId, filters);
  const act = useWasteAction(branchId);
  const printSlip = usePrintWasteSlip(branchId);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const selectedIds = Object.keys(selected).filter((id) => selected[id]);
  const toggle = (id: string) => setSelected((s) => ({ ...s, [id]: !s[id] }));
  const [why, setWhy] = useState<Record<string, string>>({});
  const SHIFTS = [
    { value: "Morning", label: t("inv.pg.waste.shiftMorning") },
    { value: "Afternoon", label: t("inv.pg.waste.shiftAfternoon") },
    { value: "Evening", label: t("inv.pg.waste.shiftEvening") },
    { value: "Night", label: t("inv.pg.waste.shiftNight") },
  ];
  const run = (id: string, action: "approve" | "reject" | "reverse") => {
    const text = why[id]?.trim() ?? "";
    if (action === "reverse" && text.length < 3) return toast.error(t("inv.pg.waste.reverseReasonRequired"));
    act.mutate({ id, action, body: action === "reverse" ? { reason: text } : { note: text || undefined } }, {
      onSuccess: () => toast.success(t("inv.pg.waste.done")),
      onError: (e) => toast.error(e instanceof ApiError ? e.message : t("inv.pg.waste.updateError")),
    });
  };
  const max = Math.max(1, ...(report?.trend ?? []).map((tr) => tr.entries));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("inv.pg.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("inv.pg.subtitle")}</p>
        </div>
        <LogWasteDialog branchId={branchId} />
      </div>
      {entries && entries.length > 0 && (
        <div className="flex items-center justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={selectedIds.length === 0 || printSlip.isPending}
            onClick={() =>
              printSlip.mutate(selectedIds, {
                onSuccess: (r) => toast.success(t("inv.pg.waste.printed", { count: r.printed })),
                onError: (e) => toast.error(e instanceof ApiError ? e.message : t("inv.pg.waste.printError")),
              })
            }
          >
            {t("inv.pg.waste.printSlip")}
          </Button>
        </div>
      )}
      <InventoryTabs />

      <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-7">
        <div className="flex flex-col gap-1.5"><Label htmlFor="w-from">{t("inv.pg.waste.from")}</Label><Input id="w-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="w-to">{t("inv.pg.waste.to")}</Label><Input id="w-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="w-i">{t("inv.pg.waste.item")}</Label>
          <select id="w-i" className={selectClass} value={ingredientId} onChange={(e) => setIngredientId(e.target.value)}><option value="">{t("inv.pg.waste.all")}</option>{(items ?? []).map((i) => (<option key={i.id} value={i.id}>{i.name}</option>))}</select></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="w-r">{t("inv.pg.waste.reason")}</Label>
          <select id="w-r" className={selectClass} value={reason} onChange={(e) => setReason(e.target.value)}><option value="">{t("inv.pg.waste.all")}</option>{WASTE_REASONS.map((r) => (<option key={r.value} value={r.value}>{r.label}</option>))}</select></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="w-s">{t("inv.pg.waste.shift")}</Label>
          <select id="w-s" className={selectClass} value={shift} onChange={(e) => setShift(e.target.value)}><option value="">{t("inv.pg.waste.all")}</option>{SHIFTS.map((s) => (<option key={s.value} value={s.value}>{s.label}</option>))}</select></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="w-k">{t("inv.pg.waste.type")}</Label>
          <select id="w-k" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value)}><option value="">{t("inv.pg.waste.all")}</option><option value="INGREDIENT">{t("inv.pg.waste.ingredients")}</option><option value="FINISHED">{t("inv.pg.waste.finished")}</option></select></div>
        <div className="flex items-end"><a className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted" href={csvUrl("waste/export.csv", branchId, filters)}>{t("inv.pg.waste.exportCsv")}</a></div>
      </Card>

      {report && report.entryCount > 0 && (
        <section aria-label={t("inv.pg.waste.summaryAria")} className="grid gap-4 md:grid-cols-3">
          <Card className="p-4"><h2 className="mb-2 text-sm font-semibold">{t("inv.pg.waste.byItem")}</h2>
            <ul className="flex flex-col gap-1 text-sm">{report.byItem.map((r) => (<li key={r.key + r.unit} className="flex justify-between"><span>{r.label}</span><span className="tabular-nums">{r.quantity} {r.unit}</span></li>))}</ul></Card>
          <Card className="p-4"><h2 className="mb-2 text-sm font-semibold">{t("inv.pg.waste.byReason")}</h2>
            <ul className="flex flex-col gap-1 text-sm">{report.byReason.map((r) => (<li key={r.key + r.unit} className="flex justify-between"><span>{WASTE_REASONS.find((x) => x.value === r.key)?.label ?? r.key}</span><span className="tabular-nums">{r.quantity} {r.unit}</span></li>))}</ul></Card>
          <Card className="p-4"><h2 className="mb-2 text-sm font-semibold">{t("inv.pg.waste.entriesPerDay")}</h2>
            <ul className="flex flex-col gap-1 text-sm">{report.trend.map((tr) => (<li key={tr.day} className="flex items-center gap-2"><span className="w-20 text-muted-foreground">{tr.day.slice(5)}</span><span className="h-2 rounded bg-primary" style={{ width: `${(tr.entries / max) * 100}%` }} /><span className="tabular-nums">{tr.entries}</span></li>))}</ul></Card>
          <p className="text-xs text-muted-foreground md:col-span-3">{t("inv.pg.waste.note1")}{report.alreadyInProduction > 0 && ` ${t("inv.pg.waste.noteInProduction", { count: report.alreadyInProduction })}`}{report.pendingApproval > 0 && ` ${t("inv.pg.waste.notePending", { count: report.pendingApproval })}`}</p>
        </section>
      )}

      <Card className="overflow-x-auto p-0">
        {isLoading ? (
          <div className="flex flex-col gap-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
        ) : isError ? (
          <p className="p-6 text-sm text-destructive">{t("inv.pg.waste.loadError")}</p>
        ) : entries && entries.length > 0 ? (
          <Table>
            <TableHeader><TableRow><TableHead>{t("inv.pg.waste.col.when")}</TableHead><TableHead>{t("inv.pg.waste.col.item")}</TableHead><TableHead className="text-right">{t("inv.pg.waste.col.quantity")}</TableHead><TableHead>{t("inv.pg.waste.col.reason")}</TableHead><TableHead>{t("inv.pg.waste.col.status")}</TableHead><TableHead>{t("inv.pg.waste.col.by")}</TableHead>{canReview && <TableHead>{t("inv.pg.waste.col.review")}</TableHead>}</TableRow></TableHeader>
            <TableBody>
              {entries.map((w) => (
                <TableRow key={w.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" aria-label={t("inv.pg.waste.selectAria", { item: w.ingredient.name })} checked={selected[w.id] ?? false} onChange={() => toggle(w.id)} className="h-4 w-4" />
                      <span>{new Date(w.occurredAt).toLocaleString()}{w.shift ? ` · ${SHIFTS.find((s) => s.value === w.shift)?.label ?? w.shift}` : ""}</span>
                    </label>
                  </TableCell>
                  <TableCell className="font-medium">{w.ingredient.name}<span className="block text-xs text-muted-foreground">{w.kind === "FINISHED" ? t("inv.pg.waste.finished") : t("inv.pg.waste.kind.ingredient")}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{w.enteredQuantity} {w.enteredUnit}</TableCell>
                  <TableCell>{WASTE_REASONS.find((r) => r.value === w.reason)?.label}{w.includedInProduction && <span className="block text-xs text-muted-foreground">{t("inv.pg.waste.alreadyInProduction")}</span>}{w.note && <span className="block text-xs text-muted-foreground">{w.note}</span>}{w.photoUrl && <a href={w.photoUrl} target="_blank" rel="noreferrer" className="block text-xs underline">{t("inv.pg.waste.viewPhoto")}</a>}</TableCell>
                  <TableCell><Badge variant={w.status === "PENDING_APPROVAL" ? "default" : "outline"}>{t(STATUS_KEY[w.status])}</Badge>{w.reverseReason && <span className="block text-xs text-muted-foreground">{w.reverseReason}</span>}</TableCell>
                  <TableCell className="text-muted-foreground">{w.createdByName}</TableCell>
                  {canReview && (
                    <TableCell>
                      {(w.status === "POSTED" || w.status === "PENDING_APPROVAL") && (
                        <div className="flex min-w-56 flex-col gap-1">
                          <Input aria-label={t("inv.pg.waste.reasonNoteAria")} placeholder={t("inv.pg.waste.reasonNotePlaceholder")} value={why[w.id] ?? ""} onChange={(e) => setWhy({ ...why, [w.id]: e.target.value })} />
                          <div className="flex gap-1">
                            {w.status === "PENDING_APPROVAL" && <><Button size="xs" onClick={() => run(w.id, "approve")}>{t("inv.pg.waste.approve")}</Button><Button size="xs" variant="outline" onClick={() => run(w.id, "reject")}>{t("inv.pg.waste.reject")}</Button></>}
                            <Button size="xs" variant="destructive" onClick={() => run(w.id, "reverse")}>{t("inv.pg.waste.reverse")}</Button>
                          </div>
                        </div>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <p className="text-sm font-medium text-foreground">{t("inv.pg.waste.empty")}</p>
            <p className="text-sm text-muted-foreground">{t("inv.pg.waste.emptyHint")}</p>
          </div>
        )}
      </Card>
    </div>
  );
}

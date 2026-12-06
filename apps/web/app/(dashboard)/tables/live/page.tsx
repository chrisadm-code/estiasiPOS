"use client";

import { useMemo, useState } from "react";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranch } from "@/hooks/use-branch";
import { type TableBoardRow, type TableState, useTableBoard } from "@/hooks/use-nfc";
import { formatCurrency } from "@/lib/format";
import { useI18n } from "@/lib/i18n/context";
import { useNow } from "@/hooks/use-now";

// Status colours follow one rule everywhere: grey = nothing happening, green = served and open, blue = kitchen working,
// orange = money expected, red = a person must look. Colour is never the only signal: every card also says the state in words.
const STATE_LABEL_KEY: Record<TableState, string> = {
  CLOSED: "tables.stateAvailable",
  ACCESS_VERIFIED: "tables.stateGuestTappedIn",
  OPEN: "tables.stateOccupied",
  ORDER_PROCESSING: "tables.stateWithKitchen",
  PAYMENT_PENDING: "tables.statePaymentPending",
  SETTLED: "tables.statePaid",
  ATTENTION_REQUIRED: "tables.stateNeedsAttention",
};
const STATE_CHIP: Record<TableState, { chip: string; edge: string }> = {
  CLOSED: { chip: "bg-muted text-muted-foreground", edge: "border-border" },
  ACCESS_VERIFIED: { chip: "bg-muted text-foreground", edge: "border-dashed border-muted-foreground/50" },
  OPEN: { chip: "bg-green-600/15 text-green-700 dark:text-green-400", edge: "border-green-600/50" },
  ORDER_PROCESSING: { chip: "bg-blue-600/15 text-blue-700 dark:text-blue-400", edge: "border-blue-600/50" },
  PAYMENT_PENDING: { chip: "bg-orange-500/15 text-orange-700 dark:text-orange-400", edge: "border-orange-500/60" },
  SETTLED: { chip: "bg-green-600/10 text-green-700 dark:text-green-400", edge: "border-green-600/30" },
  ATTENTION_REQUIRED: { chip: "bg-red-600/15 text-red-700 dark:text-red-400", edge: "border-red-600/60" },
};
const ORDER: TableState[] = ["ATTENTION_REQUIRED", "PAYMENT_PENDING", "ORDER_PROCESSING", "OPEN", "ACCESS_VERIFIED", "SETTLED", "CLOSED"];

function TableCard({ row }: { row: TableBoardRow }) {
  const { t } = useI18n();
  const now = useNow(30_000);
  const s = STATE_CHIP[row.state];
  const label = t(STATE_LABEL_KEY[row.state]);

  const since = (iso: string | null): string => {
    if (!iso) return "–";
    const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
    return m < 1
      ? t("tables.stateJustNow")
      : m < 60
        ? t("tables.stateMin", { minutes: m })
        : t("tables.stateHoursMin", { hours: Math.floor(m / 60), minutes: m % 60 });
  };

  return (
    <Card className={`flex flex-col gap-2 border-2 p-4 ${s.edge}`} aria-label={t("tables.stateTableCardAria", { number: row.number, status: label })}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-foreground">{row.name ?? t("tables.tableNumberLabel", { number: row.number })}</p>
          <p className="truncate text-xs text-muted-foreground">{row.floor} · {t("tables.stateSeats", { count: row.capacity })}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${s.chip}`}>{label}</span>
      </div>
      {row.reasons.length > 0 && <p className="text-xs text-muted-foreground">{row.reasons[0]}{row.reasons.length > 1 ? ` ${t("tables.stateMore", { count: row.reasons.length - 1 })}` : ""}</p>}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <div><dt className="text-xs text-muted-foreground">{t("tables.liveBill")}</dt><dd className="font-semibold tabular-nums">{row.orderCount ? formatCurrency(Number(row.billTotal)) : "–"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t("tables.liveOrders")}</dt><dd className="font-semibold tabular-nums">{row.orderCount}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t("tables.liveSeated")}</dt><dd>{since(row.sessionOpenedAt)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t("tables.liveLastActivity")}</dt><dd>{since(row.lastActivityAt)}</dd></div>
        {row.guestCount > 0 && <div><dt className="text-xs text-muted-foreground">{t("tables.liveGuests")}</dt><dd>{row.guestCount}</dd></div>}
        {row.openedVia === "NFC" && <div><dt className="text-xs text-muted-foreground">{t("tables.liveOpenedBy")}</dt><dd>{t("tables.liveGuestTap")}</dd></div>}
      </dl>
    </Card>
  );
}

export default function LiveTablesPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const { data, isLoading, isError, refetch } = useTableBoard(branchId);
  const [filter, setFilter] = useState<TableState | "ALL">("ALL");
  const [floor, setFloor] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"state" | "number" | "activity" | "bill">("state");

  const floors = useMemo(() => [...new Set((data?.tables ?? []).map((tb) => tb.floor))], [data]);
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (data?.tables ?? []).filter((tb) => (filter === "ALL" || tb.state === filter) && (!floor || tb.floor === floor) && (!term || `${tb.number} ${tb.name ?? ""}`.toLowerCase().includes(term)));
    const by = {
      state: (a: TableBoardRow, b2: TableBoardRow) => ORDER.indexOf(a.state) - ORDER.indexOf(b2.state) || a.number.localeCompare(b2.number, undefined, { numeric: true }),
      number: (a: TableBoardRow, b2: TableBoardRow) => a.number.localeCompare(b2.number, undefined, { numeric: true }),
      activity: (a: TableBoardRow, b2: TableBoardRow) => (b2.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""),
      bill: (a: TableBoardRow, b2: TableBoardRow) => Number(b2.billTotal) - Number(a.billTotal),
    }[sort];
    return [...list].sort(by);
  }, [data, filter, floor, q, sort]);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("tables.liveTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("tables.liveSubtitle")}</p>
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}</div>
      ) : isError || !data ? (
        <Card className="p-6 text-sm"><p className="text-destructive">{t("tables.liveCouldNotLoad")}</p><button className="mt-2 underline" onClick={() => void refetch()}>{t("tables.liveTryAgain")}</button></Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Card className="p-3"><p className="text-xs text-muted-foreground">{t("tables.liveActiveSessions")}</p><p className="text-2xl font-semibold tabular-nums">{data.activeSessions}</p></Card>
            <Card className="p-3"><p className="text-xs text-muted-foreground">{t("tables.liveOpenOrders")}</p><p className="text-2xl font-semibold tabular-nums">{data.activeOrders}</p></Card>
            <Card className="p-3"><p className="text-xs text-muted-foreground">{t("tables.statePaymentPending")}</p><p className="text-2xl font-semibold tabular-nums">{data.counts.PAYMENT_PENDING}</p></Card>
            <Card className="p-3"><p className="text-xs text-muted-foreground">{t("tables.stateNeedsAttention")}</p><p className="text-2xl font-semibold tabular-nums">{data.counts.ATTENTION_REQUIRED}</p></Card>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label={t("tables.liveFilterByStateAria")}>
            <button type="button" aria-pressed={filter === "ALL"} onClick={() => setFilter("ALL")} className={`h-10 rounded-full border px-3 text-sm ${filter === "ALL" ? "border-primary bg-primary/10 font-semibold" : "border-border"}`}>{t("tables.liveAll", { count: data.tables.length })}</button>
            {ORDER.map((s) => (
              <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={`h-10 rounded-full border px-3 text-sm ${filter === s ? "border-primary bg-primary/10 font-semibold" : "border-border"}`}>{t(STATE_LABEL_KEY[s])} ({data.counts[s]})</button>
            ))}
          </div>

          <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
            <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-1"><Label htmlFor="t-search">{t("tables.liveSearch")}</Label><Input id="t-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("tables.liveSearchPlaceholder")} /></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="t-floor">{t("tables.floor")}</Label><select id="t-floor" className={selectClass} value={floor} onChange={(e) => setFloor(e.target.value)}><option value="">{t("tables.liveAllFloors")}</option>{floors.map((f) => <option key={f}>{f}</option>)}</select></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="t-sort">{t("tables.liveSortBy")}</Label><select id="t-sort" className={selectClass} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="state">{t("tables.liveSortNeedsMeFirst")}</option><option value="number">{t("tables.liveSortTableNumber")}</option><option value="activity">{t("tables.liveSortLatestActivity")}</option><option value="bill">{t("tables.liveSortBiggestBill")}</option></select></div>
          </Card>

          {rows.length === 0 ? (
            <Card className="py-10 text-center text-sm text-muted-foreground">{data.tables.length === 0 ? t("tables.liveNoTablesYet") : t("tables.liveNoMatch")}</Card>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{rows.map((row) => <li key={row.id}><TableCard row={row} /></li>)}</ul>
          )}
        </>
      )}
    </div>
  );
}

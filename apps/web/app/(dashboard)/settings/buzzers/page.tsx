"use client";

import { useState } from "react";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranch } from "@/hooks/use-branch";
import { useBuzzerActions, useBuzzers } from "@/hooks/use-paging";
import { useFloors } from "@/hooks/use-tables";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { useI18n } from "@/lib/i18n/context";

export default function BuzzersPage() {
  const { t } = useI18n();
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("set.buzzers.couldNotDoThat"));
  const { branchId } = useBranch();
  const { data: buzzers, isLoading } = useBuzzers(branchId);
  const { data: floors } = useFloors(branchId, true);
  const act = useBuzzerActions(branchId);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [tableId, setTableId] = useState("");
  const [driver, setDriver] = useState<"SIMULATED" | "WEBHOOK">("SIMULATED");
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const tables = (floors ?? []).flatMap((f) => f.tables.map((t) => ({ id: t.id, label: `${f.name} · ${t.number}` })));
  const free = tables.filter((t) => !buzzers?.some((b) => b.tableId === t.id));

  const add = () => {
    setErr(null);
    act.create.mutate({ name: name.trim(), number: number.trim() || null, tableId: tableId || null, driver, webhookUrl: driver === "WEBHOOK" ? url.trim() : null, webhookSecret: driver === "WEBHOOK" && secret ? secret : null }, {
      onSuccess: () => { setName(""); setNumber(""); setTableId(""); setUrl(""); setSecret(""); toast.success(t("set.buzzers.added")); },
      onError: (e) => setErr(e instanceof ApiError ? e.message : t("set.buzzers.couldNotAdd")),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("set.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("set.buzzers.subtitle")}</p>
      </div>
      <SettingsTabs />
      <Card className="flex flex-col gap-3 p-4 text-sm text-muted-foreground">
        <p><b className="text-foreground">{t("set.buzzers.hardwareTitle")}</b> {t("set.buzzers.hardwareIntro")}</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><b className="text-foreground">{t("set.buzzers.pollingTitle")}</b> {t("set.buzzers.pollingHelp")}</li>
          <li><b className="text-foreground">{t("set.buzzers.webhookTitle")}</b> {t("set.buzzers.webhookHelpBefore")} <code>X-OrderRestro-Signature</code> {t("set.buzzers.webhookHelpAfter")}</li>
        </ul>
        <p>{t("set.buzzers.disclaimer")}</p>
      </Card>

      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <Input aria-label={t("set.name")} placeholder={t("set.buzzers.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
        <Input aria-label={t("set.buzzers.printedNumber")} placeholder={t("set.buzzers.printedNumberPlaceholder")} value={number} onChange={(e) => setNumber(e.target.value)} />
        <select aria-label={t("set.table")} className={selectClass} value={tableId} onChange={(e) => setTableId(e.target.value)}><option value="">{t("set.buzzers.tableLater")}</option>{free.map((t) => (<option key={t.id} value={t.id}>{t.label}</option>))}</select>
        <select aria-label={t("set.buzzers.howItConnects")} className={selectClass} value={driver} onChange={(e) => setDriver(e.target.value as "SIMULATED" | "WEBHOOK")}><option value="SIMULATED">{t("set.buzzers.driverPolling")}</option><option value="WEBHOOK">{t("set.buzzers.driverWebhook")}</option></select>
        {driver === "WEBHOOK" && (<><Input aria-label={t("set.buzzers.baseStationUrl")} placeholder="http://192.168.1.50/page" value={url} onChange={(e) => setUrl(e.target.value)} /><Input aria-label={t("set.buzzers.signingSecret")} placeholder={t("set.buzzers.secretPlaceholder")} value={secret} onChange={(e) => setSecret(e.target.value)} /></>)}
        <div><Button disabled={!name.trim() || act.create.isPending} onClick={add}>{t("set.buzzers.add")}</Button></div>
        {err && <p role="alert" className="text-sm text-destructive sm:col-span-3">{err}</p>}
      </Card>

      {isLoading ? <Skeleton className="h-32 rounded-xl" /> : buzzers && buzzers.length > 0 ? (
        <div className="flex flex-col gap-3">
          {buzzers.map((b) => (
            <Card key={b.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{b.name}{b.number ? ` · #${b.number}` : ""}</span>
                <Badge variant="outline">{b.driver === "WEBHOOK" ? t("set.buzzers.badgeWebhook") : t("set.buzzers.badgePolling")}</Badge>
                {b.driver === "SIMULATED" && (b.online ? <Badge>{t("set.buzzers.online")}</Badge> : <Badge variant="destructive">{t("set.buzzers.offline")}</Badge>)}
                {b.activeCall && <Badge variant="outline">{t("set.buzzers.pagingNow")}</Badge>}
                {!b.isActive && <Badge variant="outline">{t("set.switchedOff")}</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <select aria-label={t("set.buzzers.tableFor", { name: b.name })} className={`${selectClass} max-w-56`} value={b.tableId ?? ""} onChange={(e) => act.update.mutate({ id: b.id, data: { tableId: e.target.value || null } }, { onError: fail })}>
                  <option value="">{t("set.buzzers.noTable")}</option>
                  {tables.filter((t) => t.id === b.tableId || !buzzers.some((o) => o.tableId === t.id)).map((t) => (<option key={t.id} value={t.id}>{t.label}</option>))}
                </select>
                <Button size="sm" variant="outline" onClick={() => act.test.mutate(b.id, { onSuccess: (r) => toast.success(r.call.state === "FAILED" ? t("set.buzzers.couldNotReach", { error: r.call.error ?? "" }) : r.deviceOnline === false ? t("set.buzzers.callQueuedOffline") : t("set.buzzers.testCallSent")), onError: fail })}>{t("set.buzzers.testCall")}</Button>
                <Button size="sm" variant="outline" onClick={() => act.update.mutate({ id: b.id, data: { isActive: !b.isActive } }, { onError: fail })}>{b.isActive ? t("set.switchOff") : t("set.switchOn")}</Button>
                <Button size="sm" variant="destructive" onClick={() => window.confirm(t("set.buzzers.deleteConfirm", { name: b.name })) && act.remove.mutate(b.id, { onError: fail })}>{t("set.delete")}</Button>
              </div>
              {b.driver === "SIMULATED" && <p className="text-xs text-muted-foreground">{t("set.buzzers.deviceToken")} <code className="select-all">{b.deviceToken}</code></p>}
              {b.driver === "WEBHOOK" && <p className="truncate text-xs text-muted-foreground">{t("set.buzzers.callsGoTo")} {b.webhookUrl}{b.hasSecret ? ` ${t("set.buzzers.signed")}` : ` ${t("set.buzzers.notSigned")}`}</p>}
            </Card>
          ))}
        </div>
      ) : <Card className="py-10 text-center text-sm text-muted-foreground">{t("set.buzzers.empty")}</Card>}
    </div>
  );
}

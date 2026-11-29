"use client";

import { useState } from "react";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useDeviceAction, usePosDevices } from "@/hooks/use-pos-devices";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { toast } from "@/lib/toast";

type T = (key: string, vars?: Record<string, string | number>) => string;

const ago = (t: T, iso: string | null) => {
  if (!iso) return t("set.devices.never");
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return t("set.devices.justNow");
  if (m < 60) return t("set.devices.minutesAgo", { count: m });
  if (m < 1440) return t("set.devices.hoursAgo", { count: Math.round(m / 60) });
  return new Date(iso).toLocaleDateString();
};

export default function DevicesPage() {
  const { t } = useI18n();
  const { data, isLoading, isError } = usePosDevices();
  const act = useDeviceAction();
  const [confirm, setConfirm] = useState<string | null>(null);
  const run = (id: string, action: "revoke" | "restore") =>
    act.mutate({ id, action }, {
      onSuccess: () => { toast.success(action === "revoke" ? t("set.devices.phoneRemoved") : t("set.devices.phoneAllowed")); setConfirm(null); },
      onError: (e) => toast.error(e instanceof ApiError ? e.message : t("set.devices.couldNotUpdate")),
    });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("set.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("set.devices.subtitle")}</p>
      </div>
      <SettingsTabs />
      <p className="text-sm text-muted-foreground">{t("set.devices.intro")}</p>
      {isLoading ? (
        <Skeleton className="h-32 rounded-xl" />
      ) : isError ? (
        <Card className="p-6 text-sm text-destructive">{t("set.devices.loadError")}</Card>
      ) : data && data.length > 0 ? (
        <div className="flex flex-col gap-3">
          {data.map((d) => (
            <Card key={d.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{d.name}</span>
                {d.revokedAt ? <Badge variant="outline">{t("set.devices.removed")}</Badge> : <Badge>{t("set.devices.active")}</Badge>}
                <span className="text-sm text-muted-foreground">{d.user.name} · {d.platform ?? t("set.devices.phone")} {d.appVersion ?? ""}</span>
              </div>
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                <div><dt className="text-xs text-muted-foreground">{t("set.devices.lastSeen")}</dt><dd>{ago(t, d.lastSeenAt)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t("set.devices.lastSynced")}</dt><dd>{ago(t, d.lastSyncAt)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t("set.devices.waitingToSend")}</dt><dd className="tabular-nums">{d.pendingCount}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{t("set.devices.needsAttention")}</dt><dd className={`tabular-nums ${d.failedCount ? "font-semibold text-destructive" : ""}`}>{d.failedCount}</dd></div>
              </dl>
              {d.lastError && <p className="text-sm text-destructive">{t("set.devices.lastProblem")} {d.lastError}</p>}
              <div className="flex gap-2">
                {d.revokedAt ? (
                  <Button size="sm" variant="outline" onClick={() => run(d.id, "restore")}>{t("set.devices.allowAgain")}</Button>
                ) : confirm === d.id ? (
                  <><span className="self-center text-sm">{t("set.devices.stopNow")}</span><Button size="sm" variant="destructive" onClick={() => run(d.id, "revoke")}>{t("set.devices.yesRemove")}</Button><Button size="sm" variant="outline" onClick={() => setConfirm(null)}>{t("set.no")}</Button></>
                ) : (
                  <Button size="sm" variant="destructive" onClick={() => setConfirm(d.id)}>{t("set.devices.removePhone")}</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="py-14 text-center text-sm text-muted-foreground">{t("set.devices.empty")}</Card>
      )}
    </div>
  );
}

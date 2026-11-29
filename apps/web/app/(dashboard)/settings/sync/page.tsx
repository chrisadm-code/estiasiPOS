"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "@/components/ui/query-error";
import {
  useDisableSync,
  useEnableSync,
  useSyncNow,
  useSyncStatus,
  useTestSync,
} from "@/hooks/use-sync";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";

export default function SyncSettingsPage() {
  const { t } = useI18n();
  const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
  const { data, isLoading, isError, error, refetch, isFetching } = useSyncStatus();
  const test = useTestSync();
  const enable = useEnableSync();
  const syncNow = useSyncNow();
  const disable = useDisableSync();
  const [serverUrl, setServerUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [mode, setMode] = useState<"adopt" | "merge">("adopt");

  const conn = { serverUrl: serverUrl.trim(), apiKey: apiKey.trim() };

  const connect = () => {
    if (
      mode === "adopt" &&
      !window.confirm(t("set.sync.adoptConfirm"))
    )
      return;
    enable.mutate(
      { ...conn, mode },
      {
        onSuccess: () => {
          toast.success(t("set.sync.connected"));
          setApiKey("");
        },
        onError: (e) => toast.error(errMsg(e, t("set.sync.couldNotConnect"))),
      },
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <SettingsTabs />

      <Card className="flex flex-col gap-4 p-6">
        <div>
          <h2 className="text-base font-medium">{t("set.sync.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("set.sync.help")}</p>
        </div>

        {isError ? (
          <QueryError error={error} what={t("set.sync.queryWhat")} onRetry={() => void refetch()} retrying={isFetching} />
        ) : isLoading || !data ? (
          <Skeleton className="h-24 w-full" />
        ) : data.role === "server" ? (
          <p className="text-sm text-muted-foreground">
            {t("set.sync.isServerBefore")} <code>SYNC_API_KEY</code> {t("set.sync.isServerAfter")}
          </p>
        ) : data.enabled ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant={data.lastError ? "destructive" : "secondary"}>
                {data.lastError ? t("set.sync.notConnected") : t("set.sync.connectedShort")}
              </Badge>
              <span className="text-muted-foreground">{data.serverUrl}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {t("set.sync.lastSynced", { when: data.lastSyncAt ? new Date(data.lastSyncAt).toLocaleString() : t("set.never") })}
              {" · "}{t("set.sync.waitingUpload", { count: data.pendingChanges })}
            </p>
            {data.lastError && <p className="text-sm text-destructive">{data.lastError}</p>}
            {data.conflicts.length > 0 && (
              <details className="text-sm">
                <summary>{t("set.sync.conflicts", { count: data.conflicts.length })}</summary>
                <ul className="mt-2 list-disc pl-5 text-muted-foreground">
                  {data.conflicts.slice(0, 10).map((c, i) => (
                    <li key={i}>
                      {c.tbl}: {c.error}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={syncNow.isPending}
                onClick={() =>
                  syncNow.mutate(undefined, {
                    onSuccess: (r) => toast.success(t("set.sync.synced", { pulled: r.pulled, pushed: r.pushed })),
                    onError: (e) => toast.error(errMsg(e, t("set.sync.failed"))),
                  })
                }
              >
                {syncNow.isPending ? t("set.sync.syncing") : t("set.sync.syncNow")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={disable.isPending}
                onClick={() => disable.mutate(undefined, { onSuccess: () => toast.success(t("set.sync.turnedOff")) })}
              >
                {t("set.sync.turnOff")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex max-w-xl flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sync-url">{t("set.sync.serverAddress")}</Label>
              <Input
                id="sync-url"
                placeholder="https://orders.example.com"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sync-key">{t("set.sync.syncKey")}</Label>
              <Input
                id="sync-key"
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
            </div>
            <fieldset className="flex flex-col gap-2 text-sm">
              <legend className="mb-1 font-medium">{t("set.sync.firstSync")}</legend>
              <label className="flex items-start gap-2">
                <input type="radio" checked={mode === "adopt"} onChange={() => setMode("adopt")} />
                <span>
                  {t("set.sync.useServerData")}
                  <span className="block text-muted-foreground">{t("set.sync.useServerDataHelp")}</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" checked={mode === "merge"} onChange={() => setMode("merge")} />
                <span>
                  {t("set.sync.mergeBoth")}
                  <span className="block text-muted-foreground">{t("set.sync.mergeBothHelp")}</span>
                </span>
              </label>
            </fieldset>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!conn.serverUrl || !conn.apiKey || test.isPending}
                onClick={() =>
                  test.mutate(conn, {
                    onSuccess: () => toast.success(t("set.sync.testOk")),
                    onError: (e) => toast.error(errMsg(e, t("set.sync.testFailed"))),
                  })
                }
              >
                {test.isPending ? t("set.sync.testing") : t("set.int.testConnection")}
              </Button>
              <Button
                size="sm"
                disabled={!conn.serverUrl || !conn.apiKey || enable.isPending}
                onClick={connect}
              >
                {enable.isPending ? t("set.sync.connecting") : t("set.sync.connectSync")}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import { NavDot } from "@/components/layout/nav-dot";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useApplyUpdate, useUpdateCheck } from "@/hooks/use-updates";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";

// After "Update now" the updater sidecar pulls the new images (the app keeps
// running meanwhile) and then restarts the backend. Each tick asks the
// backend what the updater is doing: a reported error stops the wait with a
// real message, "done" reloads, and if the backend has gone away (restart in
// progress) the unauthenticated health route decides when it is back.
function pollUntilBackUp(t: (key: string, vars?: Record<string, string | number>) => string, onFailed: () => void, onDone: () => void) {
  // Returned so the page can stop the poller on unmount: otherwise it keeps
  // polling for up to 10 minutes and reloads whatever page the user opened.
  let done = false;
  const start = Date.now();
  const timeoutMs = 10 * 60 * 1000;
  let wentDown = false;
  const interval = setInterval(async () => {
    if (Date.now() - start > timeoutMs) {
      clearInterval(interval);
      onFailed();
      toast.error(t("set.updates.stillNotBack"));
      return;
    }
    try {
      const res = await fetch("/api/v1/system/update/progress", {
        cache: "no-store",
        credentials: "include",
      });
      if (res.ok) {
        const p = (await res.json()) as { state: string; error?: string | null };
        if (p.state === "error") {
          clearInterval(interval);
          onFailed();
          toast.error(t("set.updates.failedToast", { error: p.error ?? t("set.updates.unknownError") }));
          return;
        }
        if (p.state === "done") {
          clearInterval(interval);
          done = true;
          onDone();
          return;
        }
        return; // pulling / restarting: keep waiting
      }
    } catch {
      // backend is restarting
    }
    wentDown = true;
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (res.ok && wentDown) {
        clearInterval(interval);
        done = true;
        onDone();
      }
    } catch {
      // still down
    }
  }, 3000);
  return () => {
    clearInterval(interval);
    if (!done) onFailed();
  };
}

export default function UpdatesPage() {
  const { t } = useI18n();
  const { data, isLoading, refetch, isFetching } = useUpdateCheck();
  const applyUpdate = useApplyUpdate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [updateDone, setUpdateDone] = useState(false);
  const pollCleanup = useRef<null | (() => void)>(null);
  useEffect(() => () => pollCleanup.current?.(), []);

  const handleUpdate = () => {
    setConfirmOpen(false);
    setApplying(true);
    setUpdateDone(false);
    applyUpdate.mutate(undefined, {
      onSuccess: (result) => {
        toast.info(result.message);
        pollCleanup.current = pollUntilBackUp(
          t,
          () => setApplying(false),
          () => {
            setApplying(false);
            setUpdateDone(true);
            toast.success(t("set.updates.finished"));
          },
        );
      },
      onError: (err) => {
        setApplying(false);
        toast.error(err instanceof ApiError ? err.message : t("set.updates.couldNotStart"));
      },
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <SettingsTabs />

      {updateDone && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <span>{t("set.updates.doneBanner")}</span>
          <Button size="sm" onClick={() => window.location.reload()}>
            {t("set.updates.reloadNow")}
          </Button>
        </div>
      )}

      <Card className="flex flex-col gap-4 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-medium">{t("set.updates.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("set.updates.help")}</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {isFetching ? t("set.updates.checking") : t("set.updates.check")}
          </Button>
        </div>

        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : data ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">{t("set.updates.running")}</span>
              <Badge variant="outline">{data.currentVersion}</Badge>
              {data.latestVersion && (
                <>
                  <span className="text-muted-foreground">{t("set.updates.latest")}</span>
                  <Badge variant={data.updateAvailable || data.building ? "secondary" : "outline"}>
                    {data.latestVersion}
                  </Badge>
                </>
              )}
              {data.updateAvailable ? (
                <Badge className="gap-2">
                  <NavDot className="ml-0 h-2 w-2" label={t("set.updates.available")} />
                  {t("set.updates.available")}
                </Badge>
              ) : data.notComparable ? (
                <Badge variant="outline">{t("set.updates.edgeBuild")}</Badge>
              ) : data.building ? (
                <Badge variant="outline">{t("set.updates.building")}</Badge>
              ) : (
                <Badge variant="outline">{t("set.updates.upToDate")}</Badge>
              )}
            </div>

            {data.currentVersion === "dev" && (
              <p className="text-sm text-muted-foreground">{t("set.updates.devBuild")}</p>
            )}

            {data.notComparable && (
              <p className="text-sm text-muted-foreground">
                {t("set.updates.edgeBuildHelp", { version: data.currentVersion })}
              </p>
            )}

            {data.building && (
              <p className="text-sm text-muted-foreground">{t("set.updates.buildingHelp", { version: data.latestVersion ?? "" })}</p>
            )}

            {data.releaseUrl && (
              <a
                href={data.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-muted-foreground underline underline-offset-3 hover:text-foreground"
              >
                {t("set.updates.releaseNotes")}
              </a>
            )}

            {data.updateAvailable && (
              <Button
                className="self-start"
                disabled={applying}
                onClick={() => setConfirmOpen(true)}
              >
                {applying ? t("set.updates.updating") : t("set.updates.updateNow")}
              </Button>
            )}
          </div>
        ) : null}
      </Card>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("set.updates.dialogTitle")}</DialogTitle>
            <DialogDescription>{t("set.updates.dialogHelp")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("set.cancel")}</DialogClose>
            <Button onClick={handleUpdate}>{t("set.updates.updateNow")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

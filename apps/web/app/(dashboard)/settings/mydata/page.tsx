"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useBranch } from "@/hooks/use-branch";
import { useSettings } from "@/hooks/use-settings";
import {
  useMyDataActions,
  useMyDataSettings,
} from "@/hooks/use-mydata";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";

function SettingsForm({ branchId, s }: { branchId: string; s: {
  enabled: boolean;
  cashboxId: string | null;
  hasToken: boolean;
  tokenHint: string | null;
  providerUrl: string | null;
  effectiveProviderUrl: string;
  queueId: string | null;
  vatNumber: string | null;
  sandbox: boolean;
} }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("set.somethingWentWrong"));
  const { save, test } = useMyDataActions(branchId);
  const [enabled, setEnabled] = useState(s.enabled);
  // CashBox ID is an identifier, not a secret — it round-trips in clear text.
  const [cashboxId, setCashboxId] = useState(s.cashboxId ?? "");
  // The access token is write-only: typing a new one REPLACES the stored one.
  // It is never shown or returned by the backend; the hint comes from the API.
  const [token, setToken] = useState("");
  const [providerUrl, setProviderUrl] = useState(s.providerUrl ?? "");
  const [queueId, setQueueId] = useState(s.queueId ?? "");
  const [vatNumber, setVatNumber] = useState(s.vatNumber ?? "");

  return (
    <Card className="flex max-w-3xl flex-col gap-5 p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{t("set.md.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("set.md.help")}</p>
      </div>

      <div role="note" className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
        <strong>{t("set.md.notCertifiedStrong")}</strong> {t("set.md.notCertifiedHelp")}
      </div>

      <div className="flex items-center justify-between gap-4">
        <div>
          <Label htmlFor="md-enabled">{t("set.md.enableLabel")}</Label>
          <p className="text-xs text-muted-foreground">{t("set.md.enableHelp")}</p>
        </div>
        <Switch id="md-enabled" checked={enabled} onCheckedChange={setEnabled} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="md-cashbox">{t("set.md.cashboxId")}</Label>
          <Input id="md-cashbox" value={cashboxId} onChange={(e) => setCashboxId(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" />
          <p className="text-xs text-muted-foreground">{t("set.md.cashboxHelp")}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="md-token">{t("set.md.accessToken")}</Label>
          <Input id="md-token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={s.hasToken ? (s.tokenHint ?? t("set.md.tokenSet")) : t("set.md.tokenNone")} />
          <p className="text-xs text-muted-foreground">
            {s.hasToken
              ? t("set.md.tokenStored", { hint: s.tokenHint ?? "" })
              : t("set.md.tokenNoneHelp")}
            {" "}
            {t("set.md.tokenReplace")}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="md-url">{t("set.md.providerUrl")}</Label>
          <Input id="md-url" type="url" value={providerUrl} onChange={(e) => setProviderUrl(e.target.value)} placeholder={s.effectiveProviderUrl} />
          <p className="text-xs text-muted-foreground">{t("set.md.providerHelp")}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="md-queue">{t("set.md.queueId")}</Label>
          <Input id="md-queue" value={queueId} onChange={(e) => setQueueId(e.target.value)} />
          <p className="text-xs text-muted-foreground">{t("set.md.queueHelp")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 sm:max-w-xs">
        <Label htmlFor="md-vat">{t("set.md.vatNumber")}</Label>
        <Input id="md-vat" value={vatNumber} onChange={(e) => setVatNumber(e.target.value)} placeholder="EL123456789" />
        <p className="text-xs text-muted-foreground">{t("set.md.vatHelp")}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {s.sandbox ? t("set.md.sandboxBadge") : t("set.md.productionBadge")}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={test.isPending}
            onClick={() =>
              test.mutate(undefined, {
                onSuccess: (r) =>
                  r.reachable
                    ? toast.success(t("set.md.testOk"))
                    : toast.error(t("set.md.testFail", { error: r.error ?? "" })),
                onError: (e) => toast.error(errMsg(e)),
              })
            }
          >
            {t("set.md.test")}
          </Button>
          <Button
            disabled={save.isPending}
            onClick={() =>
              save.mutate(
                {
                  enabled,
                  cashboxId,
                  accessToken: token,
                  providerUrl: providerUrl || null,
                  queueId: queueId || null,
                  vatNumber: vatNumber || null,
                },
                {
                  onSuccess: () => {
                    setToken("");
                    toast.success(t("set.saved"));
                  },
                  onError: (e) => toast.error(errMsg(e)),
                },
              )
            }
          >
            {t("set.save")}
          </Button>
        </div>
      </div>
    </Card>
  );
}

export default function MyDataPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const { data, isLoading } = useMyDataSettings(branchId);
  const country = useSettings(branchId).data?.branch.country;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("set.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("set.subtitle")}</p>
      </div>
      <SettingsTabs />
      {country && country !== "GR" ? (
        <Card className="max-w-3xl p-6 text-sm">
          {t("set.md.notGreece")}
        </Card>
      ) : isLoading || !data || !branchId ? (
        <Skeleton className="h-72 max-w-3xl rounded-xl" />
      ) : (
        <SettingsForm key={`${branchId}|${data.enabled}|${data.cashboxId}|${data.hasToken}`} branchId={branchId} s={data} />
      )}
    </div>
  );
}

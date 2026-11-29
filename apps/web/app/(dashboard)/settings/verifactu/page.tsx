"use client";

import { useRef, useState } from "react";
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
  useVerifactuActions,
  useVerifactuRecords,
  useVerifactuSettings,
  type VerifactuEnvironment,
  type VerifactuRecordRow,
  type VerifactuSettings,
} from "@/hooks/use-verifactu";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

const euro = (cents: number) => `${(cents / 100).toFixed(2)} €`;

const STATUS_LABEL: Record<VerifactuRecordRow["status"], string> = {
  PENDING: "Waiting to send",
  ACCEPTED: "Accepted",
  ACCEPTED_WITH_ERRORS: "Accepted with errors",
  REJECTED: "Rejected",
  ERROR: "Will retry",
};

const STATUS_LABEL_KEY: Record<VerifactuRecordRow["status"], string> = {
  PENDING: "set.vf.statusPending",
  ACCEPTED: "set.vf.statusAccepted",
  ACCEPTED_WITH_ERRORS: "set.vf.statusAcceptedWithErrors",
  REJECTED: "set.vf.statusRejected",
  ERROR: "set.vf.statusRetry",
};

function SettingsForm({ branchId, s }: { branchId: string; s: VerifactuSettings }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("set.somethingWentWrong"));
  const { save, certificate } = useVerifactuActions(branchId);
  const [enabled, setEnabled] = useState(s.enabled);
  const [environment, setEnvironment] = useState<VerifactuEnvironment>(s.environment);
  const [series, setSeries] = useState(s.seriesPrefix);
  const [password, setPassword] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const hasRecords = Object.values(s.counts).some((n) => n > 0);

  return (
    <Card className="flex max-w-3xl flex-col gap-5 p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{t("set.vf.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("set.vf.help")}</p>
      </div>

      <div role="note" className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
        <strong>{t("set.vf.notCertifiedStrong")}</strong> {t("set.vf.notCertifiedHelp")}
      </div>

      {s.problems.length > 0 && (
        <ul className="list-disc rounded-xl border border-destructive/30 bg-destructive/5 p-4 pl-8 text-sm text-destructive">
          {s.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-4">
        <div>
          <Label htmlFor="vf-enabled">{t("set.vf.enableLabel")}</Label>
          <p className="text-xs text-muted-foreground">{t("set.vf.enableHelp")}</p>
        </div>
        <Switch id="vf-enabled" checked={enabled} onCheckedChange={setEnabled} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="vf-env">{t("set.vf.environment")}</Label>
          <select
            id="vf-env"
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as VerifactuEnvironment)}
          >
            <option value="TEST">{t("set.vf.envTest")}</option>
            <option value="PRODUCTION">{t("set.vf.envProduction")}</option>
          </select>
          <p className="text-xs text-muted-foreground">{t("set.vf.envHelp")}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="vf-series">{t("set.vf.series")}</Label>
          <Input id="vf-series" value={series} maxLength={12} disabled={hasRecords} onChange={(e) => setSeries(e.target.value)} />
          <p className="text-xs text-muted-foreground">
            {t("set.vf.nextNumber", { number: `${s.seriesPrefix}-${String(s.nextNumber).padStart(6, "0")}` })}
          </p>
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          disabled={save.isPending}
          onClick={() =>
            save.mutate(
              { enabled, environment, seriesPrefix: series },
              { onSuccess: () => toast.success(t("set.saved")), onError: (e) => toast.error(errMsg(e)) },
            )
          }
        >
          {t("set.save")}
        </Button>
      </div>

      <hr className="border-border" />

      <div className="flex flex-col gap-3">
        <div>
          <h3 className="font-medium text-foreground">{t("set.vf.certTitle")}</h3>
          <p className="text-sm text-muted-foreground">{t("set.vf.certHelp")}</p>
        </div>
        {s.hasCertificate ? (
          <p className="text-sm">
            {t("set.vf.certLoaded")} <span className="font-mono text-xs">{s.certSubject}</span>
            {s.certExpiresAt && <> · {t("set.vf.expires", { date: new Date(s.certExpiresAt).toLocaleDateString() })}</>}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{t("set.vf.certNone")}</p>
        )}
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vf-cert">{t("set.vf.certFile")}</Label>
            <input id="vf-cert" ref={file} type="file" accept=".p12,.pfx" className="text-sm" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vf-pass">{t("set.vf.certPassword")}</Label>
            <Input id="vf-pass" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <Button
            variant="outline"
            disabled={certificate.isPending}
            onClick={() => {
              const f = file.current?.files?.[0];
              if (!f) return toast.error(t("set.vf.chooseCertFirst"));
              certificate.mutate(
                { file: f, password },
                {
                  onSuccess: () => {
                    setPassword("");
                    if (file.current) file.current.value = "";
                    toast.success(t("set.vf.certSaved"));
                  },
                  onError: (e) => toast.error(errMsg(e)),
                },
              );
            }}
          >
            {t("set.upload")}
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Records({ branchId, s }: { branchId: string; s: VerifactuSettings }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("set.somethingWentWrong"));
  const { data, isLoading } = useVerifactuRecords(branchId);
  const { send, verify } = useVerifactuActions(branchId);
  const [result, setResult] = useState<string | null>(null);

  return (
    <Card className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{t("set.vf.recordsTitle")}</h2>
          <p className="text-sm text-muted-foreground">
            {Object.entries(s.counts)
              .map(([k, n]) => t("set.vf.countEntry", { count: n, status: t(STATUS_LABEL_KEY[k as VerifactuRecordRow["status"]] ?? k).toLowerCase() }))
              .join(" · ") || t("set.vf.noRecords")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={verify.isPending}
            onClick={() =>
              verify.mutate(undefined, {
                onSuccess: (r) =>
                  setResult(
                    r.ok
                      ? t("set.vf.chainIntact", { count: r.checked })
                      : t("set.vf.chainBroken", { at: r.brokenAt ?? "", env: r.environment.toLowerCase(), reason: r.reason ?? "" }),
                  ),
                onError: (e) => toast.error(errMsg(e)),
              })
            }
          >
            {t("set.vf.checkChain")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={send.isPending}
            onClick={() =>
              send.mutate(undefined, {
                onSuccess: (r) => toast.success(r.sent ? t("set.vf.sent", { count: r.sent }) : t("set.vf.nothingToSend")),
                onError: (e) => toast.error(errMsg(e)),
              })
            }
          >
            {t("set.vf.sendNow")}
          </Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={`/api/v1/verifactu/export.xml?branchId=${encodeURIComponent(branchId)}`} />}>
            {t("set.vf.exportXml")}
          </Button>
        </div>
      </div>
      {result && (
        <p role="status" className="text-sm text-foreground">
          {result}
        </p>
      )}
      {isLoading ? (
        <Skeleton className="h-24" />
      ) : !data || data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("set.vf.recordsEmpty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-4">{t("set.vf.colInvoice")}</th>
                <th className="py-2 pr-4">{t("set.vf.colDate")}</th>
                <th className="py-2 pr-4 text-right">{t("set.total")}</th>
                <th className="py-2 pr-4">{t("set.status")}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id} className="border-t border-border align-top">
                  <td className="py-2 pr-4 font-mono text-xs">
                    {r.invoiceNumber} <span className="text-muted-foreground">{r.invoiceType}</span>
                  </td>
                  <td className="py-2 pr-4">{r.issueDate}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{euro(r.totalCents)}</td>
                  <td className={cn("py-2 pr-4", r.status === "REJECTED" && "text-destructive")}>
                    {t(STATUS_LABEL_KEY[r.status as VerifactuRecordRow["status"]] ?? STATUS_LABEL[r.status])}
                    {r.errorText && <span className="block text-xs text-muted-foreground">{r.errorCode ? `${r.errorCode}: ` : ""}{r.errorText}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default function VerifactuPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const { data, isLoading } = useVerifactuSettings(branchId);
  const country = useSettings(branchId).data?.branch.country;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("set.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("set.subtitle")}</p>
      </div>
      <SettingsTabs />
      {country && country !== "ES" ? (
        <Card className="max-w-3xl p-6 text-sm">
          {t("set.vf.notSpain")}
        </Card>
      ) : isLoading || !data || !branchId ? (
        <Skeleton className="h-72 max-w-3xl rounded-xl" />
      ) : (
        <>
          <SettingsForm key={`${branchId}|${data.enabled}|${data.environment}|${data.seriesPrefix}`} branchId={branchId} s={data} />
          <Records branchId={branchId} s={data} />
        </>
      )}
    </div>
  );
}

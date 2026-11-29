"use client";

import { AlertTriangle, CheckCircle2, CircleDashed, Copy, KeyRound, Link2, PauseCircle, ShieldAlert, Webhook } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusNote, useNoteToast } from "@/components/ui/status-note";
import { Switch } from "@/components/ui/switch";
import {
  useIntegrationActions,
  useIntegrationHub,
  useIntegrationLogs,
  type IntegrationProviderInfo,
  type IntegrationStatus,
} from "@/hooks/use-integration-hub";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";

// Status is always words plus an icon, never colour alone.
const STATUS: Record<IntegrationStatus, { label: string; labelKey: string; Icon: typeof CheckCircle2; tone: string }> = {
  NOT_CONNECTED: { label: "Not connected", labelKey: "set.int.statusNotConnected", Icon: CircleDashed, tone: "text-muted-foreground" },
  PENDING_CONFIGURATION: { label: "Pending configuration", labelKey: "set.int.statusPending", Icon: AlertTriangle, tone: "text-warning" },
  CONNECTED: { label: "Connected", labelKey: "set.int.statusConnected", Icon: CheckCircle2, tone: "text-success" },
  SYNC_ERROR: { label: "Synchronization error", labelKey: "set.int.statusSyncError", Icon: ShieldAlert, tone: "text-destructive" },
  AUTH_EXPIRED: { label: "Authentication expired", labelKey: "set.int.statusAuthExpired", Icon: ShieldAlert, tone: "text-destructive" },
  DISABLED: { label: "Disabled", labelKey: "set.int.statusDisabled", Icon: PauseCircle, tone: "text-muted-foreground" },
};

function StatusBadge({ status }: { status: IntegrationStatus }) {
  const { t } = useI18n();
  const { labelKey, Icon, tone } = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${tone}`}>
      <Icon className="h-4 w-4" aria-hidden />
      {t(labelKey)}
    </span>
  );
}

const SAMPLE_PAYLOAD = `{
  "event": "order.created",
  "orderId": "ZOM-10231",
  "paymentMode": "PREPAID",
  "customer": { "name": "Asha", "phone": "9876500011" },
  "delivery": { "address": "12 MG Road", "pincode": "560001" },
  "items": [{ "name": "Paneer Tikka", "quantity": 2 }]
}`;

function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      aria-label={`${t("set.copy")} ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
      {done ? t("set.copied") : t("set.copy")}
    </Button>
  );
}

function WebhookDetails({ p }: { p: IntegrationProviderInfo }) {
  const { t } = useI18n();
  if (!p.webhookPath) return null;
  const url = `${typeof window === "undefined" ? "" : window.location.origin}${p.webhookPath}`;
  return (
    <details className="rounded-lg border border-border bg-secondary/40 p-3 text-xs">
      <summary className="cursor-pointer font-medium text-foreground">{t("set.int.webhookSetup")}</summary>
      <div className="mt-2 flex flex-col gap-2 text-muted-foreground">
        <p>{t("set.int.webhookIntro", { name: p.name })}</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded bg-background px-2 py-1 text-foreground">{url}</code>
          <CopyButton text={url} label={t("set.int.webhookUrl")} />
        </div>
        <p>
          {t("set.int.webhookSendBefore")} <code>POST</code> {t("set.int.webhookSendHeaders")} <code>X-OrderRestro-Timestamp</code>{" "}
          {t("set.int.webhookAnd")} <code>X-OrderRestro-Signature: sha256=HMAC_SHA256(secret, timestamp + &quot;.&quot; + body)</code>.{" "}
          {t("set.int.webhookMatching")} <code>{`{"event":"ping"}`}</code> {t("set.int.webhookPingAfter")}
        </p>
        <pre className="overflow-x-auto rounded bg-background p-2 text-foreground">{SAMPLE_PAYLOAD}</pre>
        <p>{t("set.int.webhookOutroBefore")} <code>order.cancelled</code>. {t("set.int.webhookOutroAfter")}</p>
      </div>
    </details>
  );
}

function ProviderCard({ p, onConfigure }: { p: IntegrationProviderInfo; onConfigure: () => void }) {
  const { t } = useI18n();
  const { test, setEnabled, disconnect } = useIntegrationActions();
  const { note, clear, toast } = useNoteToast();
  const [showLog, setShowLog] = useState(false);
  const logs = useIntegrationLogs(showLog ? p.key : null);
  const c = p.connection;
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("set.somethingWentWrong"));
  const when = (s: string | null) => (s ? new Date(s).toLocaleString() : t("set.never"));
  const unsupported = !p.capabilities.receiveOrders && !p.capabilities.webhooks;

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[18px] font-medium text-foreground">{p.name}</h3>
          <p className="text-sm text-muted-foreground">{p.description}</p>
        </div>
        {c && (
          <div className="flex shrink-0 items-center gap-2">
            <Label htmlFor={`en-${p.key}`} className="text-xs text-muted-foreground">
              {c.enabled ? t("set.int.enabled") : t("set.int.disabled")}
            </Label>
            <Switch
              id={`en-${p.key}`}
              checked={c.enabled}
              disabled={setEnabled.isPending}
              onCheckedChange={(enabled) => setEnabled.mutate({ provider: p.key, enabled }, { onError: fail })}
            />
          </div>
        )}
      </div>

      <StatusBadge status={c?.status ?? "NOT_CONNECTED"} />

      {unsupported && (
        <p className="rounded-lg bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
          {t("set.int.unsupported", { name: p.name })} {p.requirements}
        </p>
      )}

      <WebhookDetails p={p} />

      {c && (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
          <div className="flex gap-1.5"><dt className="text-muted-foreground">{p.accountIdLabel ?? t("set.int.account")}:</dt><dd className="min-w-0 break-words text-foreground">{c.externalAccountId ?? "—"}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted-foreground">{t("set.int.lastChecked")}</dt><dd className="text-foreground">{when(c.lastSyncAt)}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted-foreground">{t("set.int.lastSuccess")}</dt><dd className="text-foreground">{when(c.lastSuccessAt)}</dd></div>
          {c.lastError && (
            <div className="flex gap-1.5 sm:col-span-2"><dt className="text-muted-foreground">{t("set.int.lastError")}</dt><dd className="min-w-0 break-words text-destructive">{c.lastError}</dd></div>
          )}
        </dl>
      )}

      <StatusNote note={note} onClear={clear} />

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onConfigure}>{c ? t("set.int.configure") : t("set.int.connect")}</Button>
        {c && (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={!c.enabled || test.isPending}
              onClick={() =>
                test.mutate(p.key, {
                  onSuccess: (r) => (r.ok ? toast.success(r.message) : toast.warning(r.message)),
                  onError: fail,
                })
              }
            >
              {test.isPending ? t("set.int.checking") : p.webhookPath ? t("set.int.checkStatus") : t("set.int.testConnection")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowLog((v) => !v)} aria-expanded={showLog}>
              {t("set.int.activity")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={disconnect.isPending}
              onClick={() => {
                if (!confirm(t("set.int.disconnectConfirm", { name: p.name }))) return;
                disconnect.mutate(p.key, { onError: fail });
              }}
            >
              {t("set.int.disconnect")}
            </Button>
          </>
        )}
      </div>

      {showLog && (
        <ul className="flex max-h-48 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border text-xs">
          {logs.isLoading && <li className="p-2 text-muted-foreground">{t("set.int.loading")}</li>}
          {logs.data?.length === 0 && <li className="p-2 text-muted-foreground">{t("set.int.noActivity")}</li>}
          {logs.data?.map((l) => (
            <li key={l.id} className="flex gap-2 p-2">
              <span className="shrink-0 text-muted-foreground">{new Date(l.createdAt).toLocaleString()}</span>
              <Badge variant="secondary" className="shrink-0">{l.level}</Badge>
              <span className="min-w-0 break-words text-foreground">{l.message}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ConfigureDialog({ p, onClose }: { p: IntegrationProviderInfo; onClose: () => void }) {
  const { t } = useI18n();
  const { save } = useIntegrationActions();
  const { note, clear, toast } = useNoteToast();
  const [account, setAccount] = useState(p.connection?.externalAccountId ?? "");
  const [values, setValues] = useState<Record<string, string>>({});
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // Blank secret fields are not sent, so a saved secret is kept unless replaced.
    const credentials = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
    save.mutate(
      { provider: p.key, externalAccountId: account || undefined, credentials },
      { onSuccess: onClose, onError: (err) => toast.error(err instanceof ApiError ? err.message : t("set.couldNotSave")) },
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{p.connection ? t("set.int.configure") : t("set.int.connect")} {p.name}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          {t("set.int.credentialsBefore", { name: p.name })} <span className="font-medium text-foreground">{t("set.int.your")}</span>{" "}
          {t("set.int.credentialsAfter")}
        </p>
        <form onSubmit={submit} className="flex flex-col gap-3" autoComplete="off">
          {p.accountIdLabel && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hub-account">{p.accountIdLabel}</Label>
              <Input id="hub-account" value={account} maxLength={120} onChange={(e) => setAccount(e.target.value)} />
            </div>
          )}
          {p.credentialFields.map((f) => {
            const isSet = p.connection?.credentialsSet[f.key];
            return (
              <div key={f.key} className="flex flex-col gap-1.5">
                <Label htmlFor={`hub-${f.key}`}>
                  {f.label}
                  {f.required ? "" : t("set.optionalSuffix")}
                </Label>
                {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
                {f.key === "webhookSecret" && (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const b = new Uint8Array(24);
                        crypto.getRandomValues(b);
                        const v = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
                        setValues({ ...values, [f.key]: v });
                      }}
                    >
                      {t("set.int.generateSecret")}
                    </Button>
                    {values[f.key] && <CopyButton text={values[f.key]} label={t("set.int.secret")} />}
                  </div>
                )}
                <Input
                  id={`hub-${f.key}`}
                  type={f.secret && f.key !== "webhookSecret" ? "password" : "text"}
                  autoComplete="off"
                  maxLength={500}
                  placeholder={isSet ? t("set.int.savedKeepBlank") : ""}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                />
              </div>
            );
          })}
          <StatusNote note={note} onClear={clear} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("set.cancel")}</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? t("set.saving") : t("set.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LinkCard({ href, icon: Icon, title, text }: { href: string; icon: typeof Webhook; title: string; text: string }) {
  const { t } = useI18n();
  return (
    <Link
      href={href}
      className="group flex items-start gap-3 rounded-2xl border border-border bg-card p-5 outline-none transition hover:border-primary/40 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <h3 className="text-[18px] font-medium text-foreground">{title}</h3>
        <p className="text-sm text-muted-foreground">{text}</p>
        <span className="mt-2 inline-block text-sm font-medium text-primary group-hover:underline">{t("set.int.open")}</span>
      </div>
    </Link>
  );
}

export default function IntegrationsPage() {
  const { t } = useI18n();
  const { data, isLoading, isError, error } = useIntegrationHub();
  const [configuring, setConfiguring] = useState<string | null>(null);
  const delivery = data?.filter((p) => p.category === "FOOD_DELIVERY") ?? [];
  const current = data?.find((p) => p.key === configuring);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("set.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("set.int.subtitle")}</p>
      </div>
      <SettingsTabs />

      <section aria-labelledby="int-delivery" className="flex flex-col gap-3">
        <h2 id="int-delivery" className="text-[20px] font-medium text-foreground">{t("set.int.deliveryTitle")}</h2>
        {delivery.find((p) => p.webhookPath)?.requirements && (
          <p className="text-sm text-muted-foreground">{delivery.find((p) => p.webhookPath)?.requirements}</p>
        )}
        {isLoading ? (
          <Skeleton className="h-40 rounded-2xl" />
        ) : isError ? (
          <p role="alert" className="text-sm text-destructive">
            {error instanceof ApiError ? error.message : t("set.int.loadError")}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {delivery.map((p) => (
              <ProviderCard key={p.key} p={p} onConfigure={() => setConfiguring(p.key)} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="int-dev" className="flex flex-col gap-3">
        <h2 id="int-dev" className="text-[20px] font-medium text-foreground">{t("set.int.automationTitle")}</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <LinkCard href="/settings/webhooks" icon={Webhook} title={t("set.int.webhooksCardTitle")} text={t("set.int.webhooksCardText")} />
          <LinkCard href="/settings/api-keys" icon={KeyRound} title={t("set.int.apiCardTitle")} text={t("set.int.apiCardText")} />
        </div>
      </section>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("set.int.notBuiltNote")}
      </p>

      {current && <ConfigureDialog key={current.key} p={current} onClose={() => setConfiguring(null)} />}
    </div>
  );
}

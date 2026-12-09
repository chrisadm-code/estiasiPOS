"use client";

import { AlertTriangle, CheckCircle2, CircleDashed, Copy, ExternalLink, FlaskConical, ShieldAlert, Zap } from "lucide-react";
import { useMemo, useState } from "react";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useGatewayActions,
  useGatewayCatalog,
  useGatewayConnections,
  useRecentGatewayPayments,
  useRefundsToReview,
  type GatewayMode,
  type GatewayPaymentRow,
  type GatewayProvider,
} from "@/hooks/use-payment-gateways";
import { ApiError } from "@/lib/api";
import { countryOptions } from "@/lib/countries";
import { useBranch } from "@/hooks/use-branch";
import { useDisplaySettings } from "@/hooks/use-settings";
import { formatCurrency } from "@/lib/format";
import { useI18n } from "@/lib/i18n/context";
import { fromMinorUnits } from "@/lib/money-units";

const LIVE_PHRASE = "ENABLE LIVE PAYMENTS";
const SELECT =
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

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

const PILL = "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-sm font-medium";
/** Words plus an icon, never colour alone. */
function StatusLine({ p }: { p: GatewayProvider }) {
  const { t } = useI18n();
  const c = p.connection;
  if (!p.integrated) return <span className="text-sm text-muted-foreground">{t("set.pg.notIntegrated")}</span>;
  if (!c) return <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><CircleDashed className="h-4 w-4" aria-hidden />{t("set.pg.notSetUp")}</span>;
  if (c.lastTestOk === false)
    return <span className={`${PILL} bg-destructive/10 text-destructive`}><ShieldAlert className="h-4 w-4" aria-hidden />{t("set.pg.connectionProblem")}</span>;
  if (!c.enabled)
    return <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><CircleDashed className="h-4 w-4" aria-hidden />{t("set.pg.savedNotOn")}</span>;
  if (c.mode === "TEST")
    return <span className={`${PILL} bg-warning/10 text-warning`}><FlaskConical className="h-4 w-4" aria-hidden />{t("set.pg.testModeOn")}</span>;
  return <span className={`${PILL} bg-success/10 text-success`}><Zap className="h-4 w-4" aria-hidden />{t("set.pg.liveOn")}</span>;
}

function CredentialsForm({ p, country, mode }: { p: GatewayProvider; country: string; mode: GatewayMode }) {
  const { t } = useI18n();
  const { save, removeCredentials, test } = useGatewayActions();
  const { note, clear, toast } = useNoteToast();
  const [values, setValues] = useState<Record<string, string>>({});
  const c = p.connection;
  const set = new Set(mode === "TEST" ? (c?.testKeys ?? []) : (c?.liveKeys ?? []));
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("set.somethingWentWrong"));
  const hook = c?.webhookPaths[mode];
  const hookUrl = hook ? `${typeof window === "undefined" ? "" : window.location.origin}${hook}` : null;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const credentials = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
        if (!Object.keys(credentials).length) return toast.info(t("set.pg.nothingNew"));
        save.mutate(
          { provider: p.key, country, mode, credentials },
          {
            onSuccess: () => {
              setValues({});
              toast.success(mode === "TEST" ? t("set.pg.testCredentialsSaved") : t("set.pg.liveCredentialsSaved"));
            },
            onError: fail,
          },
        );
      }}
    >
      {mode === "LIVE" && (
        <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning" role="note">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {t("set.pg.liveWarning")}
        </p>
      )}
      {p.fields.map((f) => {
        const isSet = set.has(f.key);
        return (
          <div key={f.key} className="flex flex-col gap-1.5">
            <Label htmlFor={`${p.key}-${mode}-${f.key}`}>
              {f.label}
              {f.required ? "" : t("set.optionalSuffix")}
            </Label>
            <Input
              id={`${p.key}-${mode}-${f.key}`}
              // Secrets are write-only: the field is a password input, autofill is off and the saved value is never shown.
              type={f.secret ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              value={values[f.key] ?? ""}
              placeholder={isSet ? (f.secret ? t("set.pg.savedKeepBlank") : t("set.pg.savedTypeToReplace")) : ""}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
            />
            {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
            {isSet && (
              <p className="inline-flex items-center gap-1 text-xs text-success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {t("set.pg.saved")}
              </p>
            )}
          </div>
        );
      })}

      {hookUrl && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-secondary/40 p-3 text-xs">
          <p className="font-medium text-foreground">{t(mode === "TEST" ? "set.pg.testWebhookUrl" : "set.pg.liveWebhookUrl")}</p>
          <p className="text-muted-foreground">{t(mode === "TEST" ? "set.pg.testWebhookHelp" : "set.pg.liveWebhookHelp", { name: p.name })}</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-background px-2 py-1 text-foreground">{hookUrl}</code>
            <CopyButton text={hookUrl} label={t("set.int.webhookUrl")} />
          </div>
        </div>
      )}

      <StatusNote note={note} onClear={clear} />

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={save.isPending}>{save.isPending ? t("set.saving") : t("set.pg.saveCredentials")}</Button>
        {c && (mode === "TEST" ? c.testKeys.length > 0 : c.liveKeys.length > 0) && (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={test.isPending || !(mode === "TEST" ? c.testComplete : c.liveComplete)}
              onClick={() =>
                test.mutate(
                  { provider: p.key, mode },
                  { onSuccess: (r) => (r.ok ? toast.success(r.message) : toast.error(r.message)), onError: fail },
                )
              }
            >
              {test.isPending ? t("set.int.checking") : t("set.int.testConnection")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-destructive"
              disabled={removeCredentials.isPending}
              onClick={() => {
                if (window.confirm(mode === "TEST" ? t("set.pg.deleteTestConfirm", { name: p.name }) : t("set.pg.deleteLiveConfirm", { name: p.name }))) {
                  removeCredentials.mutate({ provider: p.key, mode }, { onSuccess: () => toast.success(t("set.pg.credentialsDeleted")), onError: fail });
                }
              }}
            >
              {t("set.pg.deleteCredentials")}
            </Button>
          </>
        )}
      </div>
      {c?.lastTestedAt && (
        <p className="text-xs text-muted-foreground">
          {t("set.pg.lastCheck", { when: new Date(c.lastTestedAt).toLocaleString() })} — {c.lastTestOk ? t("set.pg.accepted") : (c.lastError ?? t("set.pg.failed"))}
        </p>
      )}
    </form>
  );
}

function LiveDialog({ p, open, onClose }: { p: GatewayProvider; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { setMode } = useGatewayActions();
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("set.pg.liveDialogTitle", { name: p.name })}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm">
          <dl className="grid gap-2 rounded-lg border border-border bg-secondary/40 p-3">
            <div><dt className="font-medium text-foreground">{t("set.pg.whatChanges")}</dt><dd className="text-muted-foreground">{t("set.pg.whatChangesHelp", { name: p.name })}</dd></div>
            <div><dt className="font-medium text-foreground">{t("set.pg.whatStays")}</dt><dd className="text-muted-foreground">{t("set.pg.whatStaysHelp")}</dd></div>
            <div><dt className="font-medium text-foreground">{t("set.pg.canUndo")}</dt><dd className="text-muted-foreground">{t("set.pg.canUndoHelp")}</dd></div>
            <div><dt className="font-medium text-foreground">{t("set.pg.beforeSwitching")}</dt><dd className="text-muted-foreground">{t("set.pg.beforeSwitchingHelp", { name: p.name })}</dd></div>
          </dl>
          <Label htmlFor="live-confirm">{t("set.pg.typeToConfirm", { phrase: LIVE_PHRASE })}</Label>
          <Input id="live-confirm" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
          {err && <p className="text-destructive" role="alert">{err}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("set.pg.stayTestMode")}</Button>
          <Button
            disabled={text !== LIVE_PHRASE || setMode.isPending}
            onClick={() =>
              setMode.mutate(
                { provider: p.key, mode: "LIVE", confirm: text },
                { onSuccess: onClose, onError: (e) => setErr(e instanceof ApiError ? e.message : t("set.pg.failed")) },
              )
            }
          >
            {setMode.isPending ? t("set.pg.checkingCredentials") : t("set.pg.switchToLive")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProviderSetup({ p, country, open, onToggle }: { p: GatewayProvider; country: string; open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const { setEnabled, setMode, removeConnection, removeCustom } = useGatewayActions();
  const { note, clear, toast } = useNoteToast();
  const c = p.connection;
  const [tab, setTab] = useState<GatewayMode>("TEST");
  const [liveOpen, setLiveOpen] = useState(false);
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("set.somethingWentWrong"));

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[18px] font-medium text-foreground">{p.name}</h3>
          <StatusLine p={p} />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
        {c && (
          <div className="flex items-center gap-2">
            <Label htmlFor={`en-${p.key}`} className="text-xs text-muted-foreground">{t("set.pg.acceptOnline")}</Label>
            <Switch
              id={`en-${p.key}`}
              checked={c.enabled}
              disabled={setEnabled.isPending}
              onCheckedChange={(enabled) => setEnabled.mutate({ provider: p.key, enabled }, { onError: fail })}
            />
          </div>
        )}
        <Button size="sm" variant={open || !p.integrated ? "outline" : "default"} aria-expanded={open} onClick={onToggle}>
          {open ? t("set.pg.close") : c ? t("set.pg.manage") : p.integrated ? t("set.pg.setUp") : t("set.pg.details")}
        </Button>
        </div>
      </div>

      {!open && <p className="text-sm text-muted-foreground">{p.integration}</p>}

      {!open ? null : !p.integrated ? (
        <p className="rounded-lg bg-secondary/60 px-3 py-2 text-sm text-muted-foreground">
          {t("set.pg.cannotTakePayments", { name: p.name })} {p.custom ? t("set.pg.providerYouAdded") : ""}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <p>{t("set.pg.howItWorks", { integration: p.integration })}</p>
            {p.limitations.map((l) => (
              <p key={l}>• {l}</p>
            ))}
          </div>

          <Tabs value={tab} onValueChange={(v) => setTab(v as GatewayMode)}>
            <TabsList aria-label={t("set.pg.credentialMode")} className="w-full">
              {(["TEST", "LIVE"] as const).map((m) => (
                <TabsTrigger key={m} value={m} className="min-h-11 flex-1">
                  {m === "TEST" ? t("set.pg.testCredentials") : t("set.pg.liveCredentials")}
                  {c?.mode === m && <Badge className="ml-2" variant="secondary">{t("set.pg.inUse")}</Badge>}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <CredentialsForm key={`${p.key}-${tab}`} p={p} country={country} mode={tab} />

          {c && (
            <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <p className="text-sm font-medium text-foreground">{t("set.pg.modeTitle")}</p>
              {c.mode === "TEST" ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    <strong>{t("set.pg.testModeStrong")}</strong> {t("set.pg.testModeHelp")}
                  </p>
                  <div><Button size="sm" variant="outline" disabled={!c.liveComplete} onClick={() => setLiveOpen(true)}>{t("set.pg.switchToLiveShort")}</Button>
                    {!c.liveComplete && <span className="ml-2 text-xs text-muted-foreground">{t("set.pg.saveLiveFirst")}</span>}</div>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground"><strong>{t("set.pg.liveModeStrong")}</strong> {t("set.pg.liveSince", { when: c.liveConfirmedAt ? new Date(c.liveConfirmedAt).toLocaleString() : "" })}</p>
                  <div><Button size="sm" variant="outline" disabled={setMode.isPending} onClick={() => setMode.mutate({ provider: p.key, mode: "TEST" }, { onError: fail })}>{t("set.pg.backToTest")}</Button></div>
                </>
              )}
            </div>
          )}
          {c && <LiveDialog p={p} open={liveOpen} onClose={() => setLiveOpen(false)} />}
        </>
      )}

      <StatusNote note={note} onClear={clear} />

      {open && (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <a className="inline-flex items-center gap-1 font-medium underline underline-offset-2" href={p.docsUrl} target="_blank" rel="noopener noreferrer">
          {t("set.pg.setupDocs", { name: p.name })} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
        {c && (
          <Button size="sm" variant="ghost" className="text-destructive" disabled={removeConnection.isPending}
            onClick={() => window.confirm(t("set.pg.removeConfirm", { name: p.name })) && removeConnection.mutate(p.key, { onError: fail })}>
            {t("set.pg.removeGateway")}
          </Button>
        )}
        {p.custom && (
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => removeCustom.mutate(p.key, { onError: fail })}>
            {t("set.pg.deleteCustom")}
          </Button>
        )}
      </div>
      )}
    </Card>
  );
}

function CustomProviderDialog({ country, open, onClose, adapters }: { country: string; open: boolean; onClose: () => void; adapters: { key: string; name: string }[] }) {
  const { t } = useI18n();
  const { saveCustom } = useGatewayActions();
  const [name, setName] = useState("");
  const [docsUrl, setDocsUrl] = useState("");
  const [adapter, setAdapter] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("set.pg.addCustomTitle")}</DialogTitle></DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
            saveCustom.mutate(
              { key: `custom-${key}`, name, countries: [country], docsUrl, adapter: adapter || null },
              { onSuccess: () => { setName(""); setDocsUrl(""); setAdapter(""); onClose(); }, onError: (e2) => setErr(e2 instanceof ApiError ? e2.message : t("set.pg.failed")) },
            );
          }}
        >
          <p className="text-sm text-muted-foreground">{t("set.pg.addCustomHelp")}</p>
          <Label htmlFor="cp-name">{t("set.pg.providerName")}</Label>
          <Input id="cp-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          <Label htmlFor="cp-docs">{t("set.pg.docsLink")}</Label>
          <Input id="cp-docs" type="url" value={docsUrl} onChange={(e) => setDocsUrl(e.target.value)} required />
          <Label htmlFor="cp-adapter">{t("set.pg.useExisting")}</Label>
          <select id="cp-adapter" className={SELECT} value={adapter} onChange={(e) => setAdapter(e.target.value)}>
            <option value="">{t("set.pg.noneReferenceOnly")}</option>
            {adapters.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
          </select>
          {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("set.cancel")}</Button>
            <Button type="submit" disabled={saveCustom.isPending}>{t("set.pg.addProvider")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const PAY_LABEL_KEY: Record<string, string> = {
  NEEDS_REVIEW: "set.pg.payNeedsReview",
  SUCCEEDED: "set.pg.paySucceeded",
  CREATED: "set.pg.payWaiting",
  EXPIRED: "set.pg.payExpired",
  FAILED: "set.pg.payCouldNotCreate",
};

function PaymentRow({ r }: { r: GatewayPaymentRow }) {
  const { t } = useI18n();
  const attention = r.status === "NEEDS_REVIEW";
  return (
    <li className="flex flex-col gap-1 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="font-medium tabular-nums text-foreground">{formatCurrency(fromMinorUnits(r.amountMinor, r.currency), r.currency)}</span>
        <span className={`${PILL} ${attention ? "bg-destructive/10 text-destructive" : r.status === "SUCCEEDED" ? "bg-success/10 text-success" : "bg-secondary text-muted-foreground"}`}>
          {attention && <AlertTriangle className="h-3.5 w-3.5" aria-hidden />}
          {r.status === "SUCCEEDED" && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
          {t(PAY_LABEL_KEY[r.status] ?? r.status)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {r.provider} · {r.mode === "TEST" ? t("set.pg.testPayment") : t("set.pg.livePayment")} · <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString()}</time>
      </p>
      {r.note && <p className={`text-sm ${attention ? "text-foreground" : "text-muted-foreground"}`}>{r.note}</p>}
    </li>
  );
}

/** What needs a person comes first; the history sits below it. */
function RecentPayments() {
  const { t } = useI18n();
  const q = useRecentGatewayPayments();
  const rq = useRefundsToReview();
  const badRefunds = rq.data ?? [];
  if (q.isLoading) return <Skeleton className="h-24 w-full" />;
  if (q.isError) return <p className="text-sm text-destructive" role="alert">{t("set.pg.loadError")}</p>;
  const rows = q.data ?? [];
  const review = rows.filter((r) => r.status === "NEEDS_REVIEW");
  return (
    <>
      {badRefunds.length > 0 && (
        <Card className="flex flex-col gap-2 border-destructive/40 p-5" role="region" aria-label={t("set.pg.refundsReviewAria")}>
          <h2 className="flex items-center gap-2 text-[18px] font-medium text-foreground">
            <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden /> {t("set.pg.refundsNeedReview", { count: badRefunds.length })}
          </h2>
          <p className="text-sm text-muted-foreground">{t("set.pg.refundsReviewHelp")}</p>
          <ul className="divide-y divide-border text-sm">
            {badRefunds.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 py-3">
                <span className="font-medium tabular-nums">{formatCurrency(fromMinorUnits(r.amountMinor, r.currency), r.currency)} · {r.provider}{r.providerRefundId ? ` · ${r.providerRefundId}` : ""}</span>
                {r.note && <span className="text-muted-foreground">{r.note}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {review.length > 0 && (
        <Card className="flex flex-col gap-2 border-destructive/40 p-5" role="region" aria-label={t("set.pg.paymentsReviewAria")}>
          <h2 className="flex items-center gap-2 text-[18px] font-medium text-foreground">
            <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden /> {t("set.pg.paymentsNeedReview", { count: review.length })}
          </h2>
          <p className="text-sm text-muted-foreground">{t("set.pg.paymentsReviewHelp")}</p>
          <ul className="divide-y divide-border">{review.map((r) => <PaymentRow key={r.id} r={r} />)}</ul>
        </Card>
      )}
      <Card className="flex flex-col gap-1 p-5">
        <h2 className="text-[18px] font-medium text-foreground">{t("set.pg.recentTitle")}</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("set.pg.recentEmpty")}</p>
        ) : (
          <ul className="divide-y divide-border">{rows.map((r) => <PaymentRow key={r.id} r={r} />)}</ul>
        )}
      </Card>
    </>
  );
}

export default function PaymentGatewaysPage() {
  const { t } = useI18n();
  const conns = useGatewayConnections();
  const { branchId } = useBranch();
  // "Where is your business based?" is the BRANCH's country, not one provider's.
  // Reading it from the first gateway connection meant the answer flipped to
  // whatever row the API happened to return first: with Stripe saved as ES and
  // Stripe Terminal as GR, every refresh showed Spain again. The branch carries
  // the real answer, so it wins; a connection country is only a fallback for
  // when the branch row has not loaded yet.
  const branchCountry = useDisplaySettings(branchId).data?.branch.country ?? "";
  const saved = conns.data?.[0]?.country ?? "";
  const [picked, setPicked] = useState<string | null>(null);
  // `||`, not `??`: an unloaded branch yields "", and an empty string must fall
  // through to the connection country rather than pin the select to nothing.
  const country = picked || branchCountry || saved;
  const catalog = useGatewayCatalog(country);
  const options = useMemo(() => countryOptions(), []);
  const [customOpen, setCustomOpen] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-5">
      <SettingsTabs />
      <header className="flex flex-col gap-1">
        <h1 className="text-[24px] font-semibold text-foreground">{t("set.pg.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("set.pg.subtitle")}</p>
      </header>

      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-[18px] font-medium text-foreground">{t("set.pg.stepCountry")}</h2>
        <Label htmlFor="gw-country" className="sr-only">{t("set.pg.businessCountry")}</Label>
        <select id="gw-country" className={SELECT} value={country} onChange={(e) => setPicked(e.target.value)}>
          <option value="" disabled>{t("set.pg.chooseCountry")}</option>
          {options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
        </select>
        <p className="text-xs text-muted-foreground">{t("set.pg.countryFilterHelp")}</p>
      </Card>

      {country && (
        <section className="flex flex-col gap-3" aria-labelledby="gw-choose">
          <h2 id="gw-choose" className="text-[18px] font-medium text-foreground">{t("set.pg.stepGateway")}</h2>
          {catalog.isLoading && <Skeleton className="h-32 w-full" />}
          {catalog.data && (
            <>
              <p className="text-xs text-muted-foreground">{t("set.pg.listOrderNote", { date: catalog.data.researchedAt })}</p>
              {catalog.data.providers.length === 0 && (
                <p className="rounded-lg bg-secondary/60 px-3 py-2 text-sm text-muted-foreground">{t("set.pg.noGateways")}</p>
              )}
              {catalog.data.providers.map((p) => (
                <ProviderSetup key={p.key} p={p} country={country} open={openKey === p.key} onToggle={() => setOpenKey(openKey === p.key ? null : p.key)} />
              ))}
              <div>
                <Button variant="outline" onClick={() => setCustomOpen(true)}>{t("set.pg.customProvider")}</Button>
              </div>
              <CustomProviderDialog
                country={country}
                open={customOpen}
                onClose={() => setCustomOpen(false)}
                adapters={catalog.data.providers.filter((p) => p.integrated && !p.custom).map((p) => ({ key: p.key, name: p.name }))}
              />
            </>
          )}
        </section>
      )}

      <RecentPayments />
    </div>
  );
}

"use client";

import { useState } from "react";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useBranch } from "@/hooks/use-branch";
import {
  type NfcTag,
  type Provisioning,
  type TagWithBundle,
  useCreateNfcTag,
  useDisableNfcTag,
  useNfcSettings,
  useNfcTags,
  useNfcTaps,
  useReplaceNfcTag,
  useRotateNfcTag,
  useTestNfcTag,
  useUpdateNfcSettings,
} from "@/hooks/use-nfc";
import { useFloors } from "@/hooks/use-tables";
import { ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n/context";
import { toast } from "@/lib/toast";

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const STATUS = {
  PROVISIONING: { labelKey: "tables.nfcTagNotProven", variant: "secondary" as const },
  ACTIVE: { labelKey: "tables.nfcTagActive", variant: "default" as const },
  DISABLED: { labelKey: "tables.nfcTagDisabled", variant: "outline" as const },
} satisfies Record<NfcTag["status"], { labelKey: string; variant: "default" | "outline" | "secondary" }>;

function Copy({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs">{label}</Label>
      <div className="flex gap-2">
        <input readOnly value={value} onFocus={(e) => e.currentTarget.select()} className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2 font-mono text-xs" aria-label={label} />
        <Button type="button" variant="outline" className="h-11" onClick={() => { void navigator.clipboard?.writeText(value); toast.success(t("tables.nfcCopiedToast")); }}>{t("tables.copy")}</Button>
      </div>
    </div>
  );
}

/** Shown once: after this the keys cannot be read back. */
function ProvisioningDialog({ result, onClose }: { result: TagWithBundle; onClose: () => void }) {
  const { t } = useI18n();
  const p: Provisioning | null = result.provisioning;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{p ? t("tables.nfcWriteThisTag") : t("tables.nfcTagAdded")}</DialogTitle>
          <DialogDescription>{t("tables.tableNumberLabel", { number: result.tag.tableNumber })}{result.tag.label ? ` · ${result.tag.label}` : ""}</DialogDescription>
        </DialogHeader>
        {p ? (
          <div className="flex flex-col gap-3 text-sm">
            <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">{t("tables.nfcKeysShownOnce")}</p>
            <Copy label={t("tables.nfcLinkToWrite")} value={p.urlTemplate} />
            <Copy label={t("tables.nfcSdmMetaReadKey")} value={p.keys.sdmMetaReadKey} />
            <Copy label={t("tables.nfcSdmFileReadKey")} value={p.keys.sdmFileReadKey} />
            <Copy label={t("tables.nfcAppMasterKey")} value={p.keys.appMasterKey} />
            <p className="text-xs text-muted-foreground">{p.note} {t("tables.nfcMirrorHint")}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{result.basicLink?.note}{result.basicLink?.requiresTableQr ? t("tables.nfcNoQrLinkYet") : ""}</p>
        )}
        <DialogFooter><Button className="h-11" onClick={onClose}>{p ? t("tables.nfcIHaveWrittenKeys") : t("tables.done")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TestDialog({ branchId, tag, onClose }: { branchId: string | null; tag: NfcTag; onClose: () => void }) {
  const { t } = useI18n();
  const test = useTestNfcTag(branchId);
  const [url, setUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    let e = "", c = "";
    try {
      const u = new URL(url.trim());
      e = u.searchParams.get("e") ?? "";
      c = u.searchParams.get("c") ?? "";
    } catch { /* not a URL: the checks below explain it */ }
    if (!e || !c) return setErr(t("tables.nfcPastFullLink"));
    setErr(null);
    test.mutate({ id: tag.id, e, c }, { onSuccess: () => { toast.success(t("tables.nfcTagVerifiedToast")); onClose(); }, onError: (x) => setErr(msg(x, t("tables.nfcTapDidNotVerify"))) });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{t("tables.nfcTestTapTitle")}</DialogTitle><DialogDescription>{t("tables.nfcTestTapDesc")}</DialogDescription></DialogHeader>
        {err && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
        <div className="flex flex-col gap-1.5"><Label htmlFor="tt-url">{t("tables.nfcLinkTagOpened")}</Label><Textarea id="tt-url" rows={3} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/t/abc123?e=…&c=…" /></div>
        <DialogFooter className="gap-2"><Button variant="outline" className="h-11" onClick={onClose}>{t("tables.cancel")}</Button><Button className="h-11" disabled={test.isPending} onClick={submit}>{test.isPending ? t("tables.nfcChecking") : t("tables.nfcVerify")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LogDialog({ branchId, tag, onClose }: { branchId: string | null; tag: NfcTag; onClose: () => void }) {
  const { t } = useI18n();
  const { data, isLoading } = useNfcTaps(branchId, tag.id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>{t("tables.nfcTapLogTitle")}</DialogTitle><DialogDescription>{t("tables.nfcTapLogDesc", { number: tag.tableNumber })}</DialogDescription></DialogHeader>
        {isLoading ? <Skeleton className="h-24" /> : !data?.length ? <p className="text-sm text-muted-foreground">{t("tables.nfcNoTapsYet")}</p> : (
          <ul className="divide-y divide-border text-sm">{data.map((tap) => (<li key={tap.id} className="flex justify-between gap-3 py-1.5"><span className={tap.result === "OK" || tap.result === "TEST_OK" ? "" : "font-medium text-destructive"}>{tap.result.replace("_", " ").toLowerCase()}</span><span className="text-muted-foreground">{tap.counter != null ? `#${tap.counter} · ` : ""}{new Date(tap.createdAt).toLocaleString()}</span></li>))}</ul>
        )}
        <DialogFooter><Button className="h-11" onClick={onClose}>{t("tables.nfcClose")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function NfcTablesPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const { data: settings, isLoading: sl, isError: se } = useNfcSettings();
  const update = useUpdateNfcSettings();
  const { data: tags, isLoading: tl } = useNfcTags(branchId);
  const { data: floors } = useFloors(branchId);
  const create = useCreateNfcTag(branchId);
  const rotate = useRotateNfcTag(branchId);
  const disable = useDisableNfcTag(branchId);
  const replace = useReplaceNfcTag(branchId);
  const [tableId, setTableId] = useState("");
  const [label, setLabel] = useState("");
  const [mode, setMode] = useState<"SECURE" | "BASIC">("SECURE");
  const [shown, setShown] = useState<TagWithBundle | null>(null);
  const [testing, setTesting] = useState<NfcTag | null>(null);
  const [log, setLog] = useState<NfcTag | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "rotate" | "replace" | "disable"; tag: NfcTag } | null>(null);
  const [reason, setReason] = useState("");
  const tables = (floors ?? []).flatMap((f) => f.tables.map((tb) => ({ id: tb.id, label: `${f.name} · ${t("tables.tableNumberLabel", { number: tb.number })}` })));

  const setFlag = (v: { nfcTablesEnabled?: boolean; autoTableSessions?: boolean }) => update.mutate(v, { onError: (e) => toast.error(msg(e, t("tables.nfcCouldNotChangeSetting"))) });
  const add = () => {
    if (!tableId) return toast.error(t("tables.nfcChooseTable"));
    create.mutate({ tableId, label: label.trim() || undefined, mode }, { onSuccess: (r) => { setShown(r); setLabel(""); }, onError: (e) => toast.error(msg(e, t("tables.nfcCouldNotAddTag"))) });
  };
  const runConfirmed = () => {
    if (!confirm) return;
    const { kind, tag } = confirm;
    const done = { onSettled: () => { setConfirm(null); setReason(""); }, onError: (e: unknown) => toast.error(msg(e, t("tables.nfcThatDidNotWork"))) };
    if (kind === "rotate") rotate.mutate(tag.id, { ...done, onSuccess: (r) => setShown(r) });
    else if (kind === "replace") replace.mutate({ id: tag.id }, { ...done, onSuccess: (r) => setShown(r) });
    else disable.mutate({ id: tag.id, reason }, { ...done, onSuccess: () => toast.success(t("tables.nfcTagDisabledToast")) });
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("tables.nfcTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("tables.nfcSubtitle")}</p>
      </div>

      {sl ? <Skeleton className="h-40 rounded-xl" /> : se || !settings ? (
        <Card className="p-4 text-sm text-muted-foreground">{t("tables.nfcNoPermission")}</Card>
      ) : (
        <Card className="flex flex-col gap-4 p-4">
          <div className="flex items-center gap-2"><Badge>{settings.mode === "ADVANCED" ? t("tables.nfcModeAdvanced") : t("tables.nfcModeBasic")}</Badge><span className="text-sm text-muted-foreground">{settings.mode === "ADVANCED" ? t("tables.nfcModeAdvancedDesc") : t("tables.nfcModeBasicDesc")}</span></div>
          <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
            <div><Label htmlFor="sw-nfc" className="font-medium">{t("tables.nfcSecureTags")}</Label><p className="text-xs text-muted-foreground">{t("tables.nfcSecureTagsDesc")}</p></div>
            <Switch id="sw-nfc" checked={settings.nfcTablesEnabled} disabled={update.isPending || (settings.autoTableSessions && settings.nfcTablesEnabled)} onCheckedChange={(v) => setFlag({ nfcTablesEnabled: v })} />
          </div>
          <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
            <div><Label htmlFor="sw-auto" className="font-medium">{t("tables.nfcAutoSessions")}</Label><p className="text-xs text-muted-foreground">{t("tables.nfcAutoSessionsDesc")}</p></div>
            <Switch id="sw-auto" checked={settings.autoTableSessions} disabled={update.isPending || !settings.nfcTablesEnabled} onCheckedChange={(v) => setFlag({ autoTableSessions: v })} />
          </div>
          <p className="text-xs text-muted-foreground">{t("tables.nfcTurningOffKeeps")}</p>
        </Card>
      )}

      {settings?.nfcTablesEnabled && (
        <>
          <Card className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_9rem_auto] sm:items-end">
            <div className="flex flex-col gap-1.5"><Label htmlFor="nt-table">{t("tables.nfcTable")}</Label><select id="nt-table" className={`${selectClass} h-11`} value={tableId} onChange={(e) => setTableId(e.target.value)}><option value="">{t("tables.nfcChoose")}</option>{tables.map((tb) => <option key={tb.id} value={tb.id}>{tb.label}</option>)}</select></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="nt-label">{t("tables.nfcLabelOptional")}</Label><Input id="nt-label" className="h-11" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder={t("tables.nfcLabelPlaceholder")} /></div>
            <div className="flex flex-col gap-1.5"><Label htmlFor="nt-mode">{t("tables.nfcType")}</Label><select id="nt-mode" className={`${selectClass} h-11`} value={mode} onChange={(e) => setMode(e.target.value as "SECURE" | "BASIC")}><option value="SECURE">{t("tables.nfcTypeSecure")}</option><option value="BASIC">{t("tables.nfcTypeOrdinary")}</option></select></div>
            <Button className="h-11" disabled={create.isPending} onClick={add}>{create.isPending ? t("tables.nfcAdding") : t("tables.nfcAddTag")}</Button>
          </Card>

          {tl ? <Skeleton className="h-32 rounded-xl" /> : !tags?.length ? (
            <Card className="py-10 text-center text-sm text-muted-foreground">{t("tables.nfcNoTagsYet")}</Card>
          ) : (
            <ul className="flex flex-col gap-3">
              {tags.map((tag) => (
                <li key={tag.id}>
                  <Card className="flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{t("tables.tableNumberLabel", { number: tag.tableNumber })}</span>{tag.label && <span className="text-sm text-muted-foreground">{tag.label}</span>}
                      <Badge variant={STATUS[tag.status].variant}>{t(STATUS[tag.status].labelKey)}</Badge>
                      <Badge variant="outline">{tag.mode === "SECURE" ? t("tables.nfcSecure") : t("tables.nfcOrdinaryCard")}</Badge>
                      {tag.replacesId && <span className="text-xs text-muted-foreground">{t("tables.nfcReplacesOlder")}</span>}
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-4">
                      <div><dt>{t("tables.nfcChip")}</dt><dd className="break-all font-mono text-foreground">{tag.uid ?? t("tables.nfcNotBoundYet")}</dd></div>
                      <div><dt>{t("tables.nfcKeys")}</dt><dd className="text-foreground">{tag.mode === "SECURE" ? t("tables.nfcVersion", { version: tag.keyVersion }) : t("tables.nfcNone")}</dd></div>
                      <div><dt>{t("tables.nfcLastGoodTap")}</dt><dd className="text-foreground">{tag.lastAuthAt ? new Date(tag.lastAuthAt).toLocaleString() : t("tables.nfcNever")}</dd></div>
                      <div><dt>{t("tables.nfcCounter")}</dt><dd className="text-foreground">{tag.lastCounter >= 0 ? tag.lastCounter : "–"}</dd></div>
                    </dl>
                    {tag.disabledReason && <p className="text-xs text-muted-foreground">{t("tables.nfcDisabledReason", { reason: tag.disabledReason })}</p>}
                    <div className="flex flex-wrap gap-2">
                      {tag.mode === "SECURE" && tag.status !== "DISABLED" && <Button variant="outline" className="h-11" onClick={() => setTesting(tag)}>{t("tables.nfcTestTap")}</Button>}
                      <Button variant="outline" className="h-11" onClick={() => setLog(tag)}>{t("tables.nfcTapLog")}</Button>
                      {tag.mode === "SECURE" && <Button variant="outline" className="h-11" onClick={() => setConfirm({ kind: "rotate", tag })}>{t("tables.nfcRotateKeys")}</Button>}
                      <Button variant="outline" className="h-11" onClick={() => setConfirm({ kind: "replace", tag })}>{t("tables.nfcReplaceTag")}</Button>
                      {tag.status !== "DISABLED" && <Button variant="outline" className="h-11 text-destructive" onClick={() => setConfirm({ kind: "disable", tag })}>{t("tables.nfcDisable")}</Button>}
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {shown && <ProvisioningDialog result={shown} onClose={() => setShown(null)} />}
      {testing && <TestDialog branchId={branchId} tag={testing} onClose={() => setTesting(null)} />}
      {log && <LogDialog branchId={branchId} tag={log} onClose={() => setLog(null)} />}
      {confirm && (
        <Dialog open onOpenChange={(o) => !o && setConfirm(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{confirm.kind === "rotate" ? t("tables.nfcRotateKeysQuestion") : confirm.kind === "replace" ? t("tables.nfcReplaceTagQuestion") : t("tables.nfcDisableTagQuestion")}</DialogTitle>
              <DialogDescription>
                {confirm.kind === "rotate" && t("tables.nfcRotateDesc")}
                {confirm.kind === "replace" && t("tables.nfcReplaceDesc")}
                {confirm.kind === "disable" && t("tables.nfcDisableDesc")}
              </DialogDescription>
            </DialogHeader>
            {confirm.kind === "disable" && <div className="flex flex-col gap-1.5"><Label htmlFor="dis-reason">{t("tables.nfcWhyKeptInRecord")}</Label><Input id="dis-reason" className="h-11" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("tables.nfcWhyPlaceholder")} /></div>}
            <DialogFooter className="gap-2">
              <Button variant="outline" className="h-11" onClick={() => setConfirm(null)}>{t("tables.cancel")}</Button>
              <Button className="h-11" variant={confirm.kind === "disable" ? "destructive" : "default"} disabled={confirm.kind === "disable" && reason.trim().length < 3} onClick={runConfirmed}>{confirm.kind === "rotate" ? t("tables.nfcRotateKeys") : confirm.kind === "replace" ? t("tables.nfcReplace") : t("tables.nfcDisableTag")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

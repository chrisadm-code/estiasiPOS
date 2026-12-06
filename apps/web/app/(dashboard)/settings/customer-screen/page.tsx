"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { selectClass } from "@/components/inventory/production-entry-dialog";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranch } from "@/hooks/use-branch";
import { useAds, useDisplayActions, useTerminals, type Terminal } from "@/hooks/use-display";
import { ApiError } from "@/lib/api";
import { getDisplayTerminal, setDisplayTerminal } from "@/lib/customer-display";
import { useI18n } from "@/lib/i18n/context";
import { toast } from "@/lib/toast";
import { useNow } from "@/hooks/use-now";

const link = (term: Terminal) => `${typeof window === "undefined" ? "" : window.location.origin}/customer-display?t=${term.token}`;

export default function CustomerScreenSettings() {
  const { t } = useI18n();
  const now = useNow(15_000);
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("set.cs.couldNotDoThat"));
  const seen = (iso: string | null) =>
    iso && now - new Date(iso).getTime() < 15_000
      ? t("set.cs.connected")
      : iso
        ? t("set.cs.notSeen")
        : t("set.cs.neverConnected");
  const { branchId } = useBranch();
  const { data: terminals, isLoading } = useTerminals(branchId);
  const { data: ads } = useAds(branchId);
  const act = useDisplayActions(branchId);
  const [name, setName] = useState("");
  const [mine, setMine] = useState<string>("");
  const [adTitle, setAdTitle] = useState("");
  const [adFor, setAdFor] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [adErr, setAdErr] = useState<string | null>(null);

  useEffect(() => {
    const id = getDisplayTerminal()?.id ?? "";
    const timer = setTimeout(() => setMine(id), 0);
    return () => clearTimeout(timer);
  }, []);
  const driveFrom = (id: string) => {
    const term = terminals?.find((x) => x.id === id);
    setDisplayTerminal(term && branchId ? { id: term.id, branchId, name: term.name } : null);
    setMine(id);
    toast.success(id ? t("set.cs.nowDriving") : t("set.cs.noLongerDriving"));
  };

  const addAd = async () => {
    if (!file) return;
    setAdErr(null);
    try {
      const up = await act.upload.mutateAsync(file);
      await act.createAd.mutateAsync({ kind: up.kind, url: up.url, title: adTitle.trim() || undefined, terminalId: adFor || null, sortOrder: (ads?.length ?? 0) + 1 });
      setFile(null); setAdTitle("");
      toast.success(t("set.cs.advertAdded"));
    } catch (e) {
      setAdErr(e instanceof ApiError ? e.message : t("set.cs.couldNotUpload"));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("set.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("set.cs.subtitle")}</p>
      </div>
      <SettingsTabs />

      <Card className="flex flex-col gap-3 p-4 text-sm">
        <p className="font-medium">{t("set.cs.behaviourTitle")}</p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li><b className="text-foreground">{t("set.cs.idleLabel")}</b> {t("set.cs.idleHelp")}</li>
          <li><b className="text-foreground">{t("set.cs.orderStartedLabel")}</b> {t("set.cs.orderStartedHelp")}</li>
          <li><b className="text-foreground">{t("set.cs.paymentLabel")}</b> {t("set.cs.paymentHelp")} <b className="text-foreground">{t("set.cs.paidLabel")}</b> {t("set.cs.paidHelp")}</li>
          <li><b className="text-foreground">{t("set.cs.leftAloneLabel")}</b> {t("set.cs.leftAloneHelp")}</li>
          <li><b className="text-foreground">{t("set.cs.connectionLostLabel")}</b> {t("set.cs.connectionLostHelp")}</li>
        </ul>
      </Card>

      <section aria-label={t("set.cs.screens")} className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">{t("set.cs.screens")}</h2>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) act.createTerminal.mutate({ name: name.trim() }, { onSuccess: () => setName(""), onError: fail }); }}>
          <Input aria-label={t("set.cs.newScreenName")} className="max-w-xs" placeholder={t("set.cs.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="outline" disabled={!name.trim() || act.createTerminal.isPending}>{t("set.cs.addScreen")}</Button>
        </form>
        {isLoading ? <Skeleton className="h-28 rounded-xl" /> : terminals && terminals.length > 0 ? terminals.map((term) => (
          <Card key={term.id} className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{term.name}</span>
              <Badge variant={seen(term.lastSeenAt) === t("set.cs.connected") ? "default" : "outline"}>{seen(term.lastSeenAt)}</Badge>
              {!term.isActive && <Badge variant="outline">{t("set.switchedOff")}</Badge>}
              {mine === term.id && <Badge>{t("set.cs.drivenByThis")}</Badge>}
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`l-${term.id}`}>{t("set.cs.openLink")}</Label>
                <div className="flex gap-2"><Input id={`l-${term.id}`} readOnly value={link(term)} onFocus={(e) => e.currentTarget.select()} />
                  <Button variant="outline" onClick={() => { void navigator.clipboard?.writeText(link(term)); toast.success(t("set.copied")); }}>{t("set.copy")}</Button></div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">{t("set.cs.idleSeconds")}<Input inputMode="numeric" defaultValue={term.idleSeconds} onBlur={(e) => Number(e.target.value) !== term.idleSeconds && act.updateTerminal.mutate({ id: term.id, data: { idleSeconds: Number(e.target.value) } }, { onError: fail })} /></label>
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">{t("set.cs.adSeconds")}<Input inputMode="numeric" defaultValue={term.adSlideSeconds} onBlur={(e) => Number(e.target.value) !== term.adSlideSeconds && act.updateTerminal.mutate({ id: term.id, data: { adSlideSeconds: Number(e.target.value) } }, { onError: fail })} /></label>
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">{t("set.cs.fit")}<select className={selectClass} defaultValue={term.adFit} onChange={(e) => act.updateTerminal.mutate({ id: term.id, data: { adFit: e.target.value as "contain" | "cover" } }, { onError: fail })}><option value="contain">{t("set.cs.fitContain")}</option><option value="cover">{t("set.cs.fitCover")}</option></select></label>
                </div>
              </div>
              <div className="rounded-xl bg-white p-2"><QRCodeSVG value={link(term)} size={96} /></div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={mine === term.id ? "outline" : "default"} onClick={() => driveFrom(mine === term.id ? "" : term.id)}>{mine === term.id ? t("set.cs.stopDriving") : t("set.cs.driveFrom")}</Button>
              <a className="inline-flex h-7 items-center rounded-lg border border-border px-2.5 text-[0.8rem] hover:bg-muted" href={link(term)} target="_blank" rel="noreferrer">{t("set.cs.open")}</a>
              <Button size="sm" variant="outline" onClick={() => act.updateTerminal.mutate({ id: term.id, data: { isActive: !term.isActive } }, { onError: fail })}>{term.isActive ? t("set.switchOff") : t("set.switchOn")}</Button>
              <Button size="sm" variant="outline" onClick={() => window.confirm(t("set.cs.newLinkConfirm")) && act.rotate.mutate(term.id, { onSuccess: () => toast.success(t("set.cs.newLinkMade")), onError: fail })}>{t("set.cs.newLink")}</Button>
              <Button size="sm" variant="destructive" onClick={() => window.confirm(t("set.cs.deleteConfirm", { name: term.name })) && act.removeTerminal.mutate(term.id, { onError: fail })}>{t("set.delete")}</Button>
            </div>
          </Card>
        )) : <Card className="py-10 text-center text-sm text-muted-foreground">{t("set.cs.emptyScreens")}</Card>}
      </section>

      <section aria-label={t("set.cs.adverts")} className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">{t("set.cs.adverts")}</h2>
        <Card className="flex flex-col gap-3 p-4">
          <p className="text-sm text-muted-foreground">{t("set.cs.advertHelp")}</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
            <label className="flex flex-col gap-1 text-sm">{t("set.cs.file")}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
            <label className="flex flex-col gap-1 text-sm">{t("set.cs.shownOn")}<select className={selectClass} value={adFor} onChange={(e) => setAdFor(e.target.value)}><option value="">{t("set.cs.everyScreen")}</option>{(terminals ?? []).map((term) => (<option key={term.id} value={term.id}>{term.name}</option>))}</select></label>
            <Button disabled={!file || act.upload.isPending || act.createAd.isPending} onClick={addAd}>{act.upload.isPending ? t("set.uploading") : t("set.cs.addAdvert")}</Button>
          </div>
          <Input aria-label={t("set.cs.advertTitle")} className="max-w-sm" placeholder={t("set.cs.advertTitlePlaceholder")} value={adTitle} onChange={(e) => setAdTitle(e.target.value)} />
          {adErr && <p role="alert" className="text-sm text-destructive">{adErr}</p>}
        </Card>
        {ads && ads.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ads.map((a) => (
              <li key={a.id}><Card className="flex flex-col gap-2 p-3">
                {a.kind === "IMAGE" ? <img src={a.url} alt={a.title ?? t("set.cs.advertTitle")} className="aspect-video w-full rounded-lg bg-black object-contain" /> : <video src={a.url} className="aspect-video w-full rounded-lg bg-black" muted controls />}
                <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate font-medium">{a.title || (a.kind === "IMAGE" ? t("set.cs.picture") : t("set.cs.video"))}</span><Badge variant="outline">{a.terminalId ? terminals?.find((term) => term.id === a.terminalId)?.name ?? t("set.cs.oneScreen") : t("set.cs.allScreens")}</Badge></div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={a.isActive} onChange={(e) => act.updateAd.mutate({ id: a.id, data: { isActive: e.target.checked } }, { onError: fail })} /> {t("set.cs.playing")}</label>
                  <Button size="xs" variant="ghost" className="ml-auto" onClick={() => window.confirm(t("set.cs.deleteAdvertConfirm")) && act.removeAd.mutate(a.id, { onError: fail })}>{t("set.delete")}</Button>
                </div>
              </Card></li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">{t("set.cs.emptyAdverts")}</p>}
      </section>
    </div>
  );
}

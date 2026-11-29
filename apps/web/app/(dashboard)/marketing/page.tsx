"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranch } from "@/hooks/use-branch";
import {
  useAudience,
  useCampaigns,
  useCoupons,
  useMarketingActions,
  usePromotions,
} from "@/hooks/use-marketing";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

const TABS = ["coupons", "happy hour", "campaigns"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL_KEY: Record<Tab, string> = {
  coupons: "crm.marketing.tab.coupons",
  "happy hour": "crm.marketing.tab.happyHour",
  campaigns: "crm.marketing.tab.campaigns",
};
// 0 = Sunday, matching Date#getDay() as stored in promotions.daysOfWeek.
const DAY_KEYS = [
  "crm.mk.day.sun",
  "crm.mk.day.mon",
  "crm.mk.day.tue",
  "crm.mk.day.wed",
  "crm.mk.day.thu",
  "crm.mk.day.fri",
  "crm.mk.day.sat",
];

function Coupons({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("crm.common.somethingWentWrong"));
  const discountText = (kind: string, value: string) =>
    kind === "PERCENT"
      ? t("crm.marketing.percentOff", { value: Number(value) })
      : t("crm.marketing.amountOff", { amount: formatCurrency(value) });
  const { data, isLoading } = useCoupons(branchId);
  const { createCoupon, couponActive, deleteCoupon } = useMarketingActions(branchId);
  const [f, setF] = useState({ code: "", kind: "PERCENT", value: "", minOrderAmount: "", usageLimit: "" });

  const submit = () => {
    createCoupon.mutate(
      {
        code: f.code,
        kind: f.kind,
        value: Number(f.value),
        minOrderAmount: f.minOrderAmount ? Number(f.minOrderAmount) : 0,
        usageLimit: f.usageLimit ? Number(f.usageLimit) : undefined,
      },
      {
        onSuccess: () => {
          toast.success(t("crm.marketing.coupon.created"));
          setF({ ...f, code: "", value: "", minOrderAmount: "", usageLimit: "" });
        },
        onError: (e) => toast.error(errMsg(e)),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <Input placeholder="CODE" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
        <select aria-label={t("crm.marketing.coupon.typeAria")} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className="rounded-lg border border-border bg-background px-2 py-2 text-sm">
          <option value="PERCENT">{t("crm.marketing.coupon.percent")}</option>
          <option value="FLAT">{t("crm.marketing.coupon.flat")}</option>
        </select>
        <Input placeholder={t("crm.marketing.coupon.value")} inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
        <Input placeholder={t("crm.marketing.coupon.minOrder")} inputMode="decimal" value={f.minOrderAmount} onChange={(e) => setF({ ...f, minOrderAmount: e.target.value })} />
        <Input placeholder={t("crm.marketing.coupon.maxUses")} inputMode="numeric" value={f.usageLimit} onChange={(e) => setF({ ...f, usageLimit: e.target.value })} />
        <Button onClick={submit} disabled={createCoupon.isPending}>{t("crm.marketing.coupon.create")}</Button>
      </Card>
      <Card className="flex flex-col divide-y divide-border p-2">
        {isLoading ? (
          <Skeleton className="m-4 h-12" />
        ) : data && data.length > 0 ? (
          data.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className={cn("font-mono font-medium", !c.isActive && "text-muted-foreground line-through")}>{c.code}</p>
                <p className="text-xs text-muted-foreground">
                  {discountText(c.kind, c.value)}
                  {Number(c.minOrderAmount) > 0 && ` · ${t("crm.marketing.coupon.minSuffix", { amount: formatCurrency(c.minOrderAmount) })}`}
                  {`${t("crm.marketing.coupon.used", { used: c.usedCount })}${c.usageLimit ? ` (${t("crm.marketing.coupon.usedOf", { used: c.usedCount, limit: c.usageLimit })})` : ""}`}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => couponActive.mutate({ id: c.id, isActive: !c.isActive })}>
                  {c.isActive ? t("crm.marketing.coupon.disable") : t("crm.marketing.coupon.enable")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => confirm(t("crm.marketing.coupon.deleteConfirm", { code: c.code })) && deleteCoupon.mutate(c.id)}>
                  {t("crm.common.delete")}
                </Button>
              </div>
            </div>
          ))
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("crm.marketing.coupon.empty")}</p>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">
        {t("crm.marketing.coupon.hint")}
      </p>
    </div>
  );
}

function HappyHour({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("crm.common.somethingWentWrong"));
  const discountText = (kind: string, value: string) =>
    kind === "PERCENT"
      ? t("crm.marketing.percentOff", { value: Number(value) })
      : t("crm.marketing.amountOff", { amount: formatCurrency(value) });
  const { data, isLoading } = usePromotions(branchId);
  const { createPromotion, promotionActive, deletePromotion } = useMarketingActions(branchId);
  const [f, setF] = useState({ name: "", kind: "PERCENT", value: "", start: "16:00", end: "19:00", days: [1, 2, 3, 4, 5] as number[] });
  const toggleDay = (d: number) => setF({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d] });

  const submit = () =>
    createPromotion.mutate(
      { name: f.name, kind: f.kind, value: Number(f.value), daysOfWeek: f.days, startTime: f.start, endTime: f.end },
      {
        onSuccess: () => { toast.success(t("crm.marketing.happy.created")); setF({ ...f, name: "", value: "" }); },
        onError: (e) => toast.error(errMsg(e)),
      },
    );

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input placeholder={t("crm.marketing.happy.namePlaceholder")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <select aria-label={t("crm.marketing.coupon.typeAria")} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className="rounded-lg border border-border bg-background px-2 py-2 text-sm">
            <option value="PERCENT">{t("crm.marketing.coupon.percent")}</option>
            <option value="FLAT">{t("crm.marketing.coupon.flat")}</option>
          </select>
          <Input placeholder={t("crm.marketing.coupon.value")} inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
          <Input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />
          <Input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {DAY_KEYS.map((key, d) => (
            <button key={key} type="button" onClick={() => toggleDay(d)} className={cn("rounded-full border px-3 py-1 text-xs", f.days.includes(d) ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground")}>
              {t(key)}
            </button>
          ))}
          <Button className="ml-auto" onClick={submit} disabled={createPromotion.isPending}>{t("crm.marketing.coupon.create")}</Button>
        </div>
      </Card>
      <Card className="flex flex-col divide-y divide-border p-2">
        {isLoading ? (
          <Skeleton className="m-4 h-12" />
        ) : data && data.length > 0 ? (
          data.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className={cn("font-medium", !p.isActive && "text-muted-foreground line-through")}>{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {discountText(p.kind, p.value)} · {p.daysOfWeek.map((d) => (DAY_KEYS[d] ? t(DAY_KEYS[d]) : d)).join(", ")} · {p.startTime}–{p.endTime}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => promotionActive.mutate({ id: p.id, isActive: !p.isActive })}>
                  {p.isActive ? t("crm.marketing.happy.pause") : t("crm.marketing.happy.resume")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => confirm(t("crm.marketing.happy.deleteConfirm", { name: p.name })) && deletePromotion.mutate(p.id)}>
                  {t("crm.common.delete")}
                </Button>
              </div>
            </div>
          ))
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("crm.marketing.happy.empty")}</p>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">{t("crm.marketing.happy.hint")}</p>
    </div>
  );
}

function AudienceCount({ branchId, id }: { branchId: string | null; id: string }) {
  const { t } = useI18n();
  const { data } = useAudience(branchId, id);
  return <span>{data ? t("crm.marketing.stats.recipients", { count: data.count }) : "…"}</span>;
}

function Campaigns({ branchId }: { branchId: string | null }) {
  const { t } = useI18n();
  const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : t("crm.common.somethingWentWrong"));
  const { data, isLoading } = useCampaigns(branchId);
  const { createCampaign, deleteCampaign, sendCampaign } = useMarketingActions(branchId);
  const [f, setF] = useState({ name: "", channel: "SMS", segment: "ALL", message: "" });

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Input placeholder={t("crm.marketing.campaign.namePlaceholder")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <select aria-label={t("crm.marketing.campaign.channelAria")} value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })} className="rounded-lg border border-border bg-background px-2 py-2 text-sm">
            <option value="SMS">SMS</option>
            <option value="WHATSAPP">WhatsApp</option>
            <option value="EMAIL">{t("crm.common.email")}</option>
          </select>
          <select aria-label={t("crm.marketing.campaign.audienceAria")} value={f.segment} onChange={(e) => setF({ ...f, segment: e.target.value })} className="rounded-lg border border-border bg-background px-2 py-2 text-sm">
            <option value="ALL">{t("crm.marketing.campaign.audienceAll")}</option>
            <option value="LOYAL">{t("crm.marketing.campaign.audienceLoyal")}</option>
            <option value="LAPSED">{t("crm.marketing.campaign.audienceLapsed")}</option>
            <option value="BIRTHDAY_MONTH">{t("crm.marketing.campaign.audienceBirthday")}</option>
          </select>
        </div>
        <textarea
          aria-label={t("crm.marketing.campaign.messageAria")}
          placeholder={t("crm.marketing.campaign.messagePlaceholder")}
          maxLength={600}
          value={f.message}
          onChange={(e) => setF({ ...f, message: e.target.value })}
          className="min-h-20 rounded-lg border border-border bg-background px-3 py-2 text-sm"
        />
        <div>
          <Button
            disabled={createCampaign.isPending}
            onClick={() =>
              createCampaign.mutate(f, {
                onSuccess: () => { toast.success(t("crm.marketing.campaign.saved")); setF({ ...f, name: "", message: "" }); },
                onError: (e) => toast.error(errMsg(e)),
              })
            }
          >
            {t("crm.marketing.campaign.save")}
          </Button>
        </div>
      </Card>
      <Card className="flex flex-col divide-y divide-border p-2">
        {isLoading ? (
          <Skeleton className="m-4 h-12" />
        ) : data && data.length > 0 ? (
          data.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium text-foreground">{c.name} <span className="text-xs text-muted-foreground">· {c.channel.toLowerCase()} · {c.segment.toLowerCase().replace("_", " ")}</span></p>
                <p className="text-xs text-muted-foreground">{c.message}</p>
                <p className="text-xs text-muted-foreground">
                  <AudienceCount branchId={branchId} id={c.id} />
                  {c.lastSentAt && ` · ${t("crm.marketing.campaign.lastSent", { date: new Date(c.lastSentAt).toLocaleString(), count: c.lastSentCount ?? 0 })}`}
                </p>
              </div>
              <div className="flex gap-2">
                <a href={`/api/v1/marketing/campaigns/${c.id}/audience.csv?branchId=${branchId}`} className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm hover:bg-secondary">
                  <Download className="mr-2 h-4 w-4" /> {t("crm.marketing.campaign.audienceCsv")}
                </a>
                <Button
                  size="sm"
                  disabled={sendCampaign.isPending}
                  onClick={() =>
                    confirm(t("crm.marketing.campaign.sendConfirm", { name: c.name })) &&
                    sendCampaign.mutate(c.id, {
                      onSuccess: (r) =>
                        toast.success(
                          r.failed
                            ? t("crm.marketing.campaign.sentFailed", { sent: r.sent, failed: r.failed })
                            : t("crm.marketing.campaign.sent", { sent: r.sent }),
                        ),
                      onError: (e) => toast.error(errMsg(e)),
                    })
                  }
                >
                  {t("crm.marketing.campaign.sendNow")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => confirm(t("crm.marketing.campaign.deleteConfirm", { name: c.name })) && deleteCampaign.mutate(c.id)}>{t("crm.common.delete")}</Button>
              </div>
            </div>
          ))
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("crm.marketing.campaign.empty")}</p>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">
        {t("crm.marketing.campaign.hintEmail")}<code>SMTP_URL</code>{t("crm.marketing.campaign.hintAnd")}<code>SMTP_FROM</code>{t("crm.marketing.campaign.hintOnServer")}
        {t("crm.marketing.campaign.hintWebhook")}<code>campaign.message</code>{t("crm.marketing.campaign.hintWebhook2")}
      </p>
    </div>
  );
}

export default function MarketingPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const [tab, setTab] = useState<Tab>("coupons");
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("crm.marketing.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("crm.marketing.subtitle")}</p>
      </div>
      <div className="flex gap-2">
        {TABS.map((tabKey) => (
          <button key={tabKey} type="button" onClick={() => setTab(tabKey)} className={cn("rounded-full border px-3.5 py-1 text-xs capitalize transition-colors", tab === tabKey ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-secondary")}>
            {t(TAB_LABEL_KEY[tabKey])}
          </button>
        ))}
      </div>
      {tab === "coupons" && <Coupons branchId={branchId} />}
      {tab === "happy hour" && <HappyHour branchId={branchId} />}
      {tab === "campaigns" && <Campaigns branchId={branchId} />}
    </div>
  );
}

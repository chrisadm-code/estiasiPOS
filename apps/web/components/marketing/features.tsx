"use client";

import {
  ChefHat,
  GitBranch,
  Gift,
  Package,
  Plug,
  QrCode,
  ShieldCheck,
  UtensilsCrossed,
  WifiOff,
} from "lucide-react";
import { Reveal, RevealGroup, RevealItem } from "@/components/marketing/reveal";
import { useI18n } from "@/lib/i18n/context";

const features = [
  {
    icon: UtensilsCrossed,
    titleKey: "crm.mk.features.dineInTitle",
    descriptionKey: "crm.mk.features.dineInDesc",
  },
  {
    icon: ChefHat,
    titleKey: "crm.mk.features.kdsTitle",
    descriptionKey: "crm.mk.features.kdsDesc",
  },
  {
    icon: QrCode,
    titleKey: "crm.mk.features.tablesTitle",
    descriptionKey: "crm.mk.features.tablesDesc",
  },
  {
    icon: Package,
    titleKey: "crm.mk.features.inventoryTitle",
    descriptionKey: "crm.mk.features.inventoryDesc",
  },
  {
    icon: Gift,
    titleKey: "crm.mk.features.crmTitle",
    descriptionKey: "crm.mk.features.crmDesc",
  },
  {
    icon: WifiOff,
    titleKey: "crm.mk.features.offlineTitle",
    descriptionKey: "crm.mk.features.offlineDesc",
  },
  {
    icon: ShieldCheck,
    titleKey: "crm.mk.features.rbacTitle",
    descriptionKey: "crm.mk.features.rbacDesc",
  },
  {
    icon: GitBranch,
    titleKey: "crm.mk.features.openTitle",
    descriptionKey: "crm.mk.features.openDesc",
  },
  {
    icon: Plug,
    titleKey: "crm.mk.features.apiTitle",
    descriptionKey: "crm.mk.features.apiDesc",
  },
];

export function Features() {
  const { t } = useI18n();
  return (
    <section id="features" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
      <Reveal className="mx-auto max-w-2xl text-center">
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {t("crm.mk.features.heading")}
        </h2>
        <p className="mt-4 text-lg text-muted-foreground">
          {t("crm.mk.features.subheading")}
        </p>
      </Reveal>

      <RevealGroup className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((f) => (
          <RevealItem
            key={f.titleKey}
            className="group rounded-2xl border border-border/60 bg-card p-6 transition-colors hover:border-primary/40"
          >
            <div className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform duration-200 group-hover:scale-110">
              <f.icon className="size-5" />
            </div>
            <h3 className="mt-4 text-[15px] font-semibold text-foreground">{t(f.titleKey)}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {t(f.descriptionKey)}
            </p>
          </RevealItem>
        ))}
      </RevealGroup>
    </section>
  );
}

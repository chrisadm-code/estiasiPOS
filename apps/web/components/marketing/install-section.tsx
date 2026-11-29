"use client";

import { Check, Copy, Github, HardDrive, Terminal } from "lucide-react";
import { useState } from "react";
import { AnimatedCounter } from "@/components/marketing/animated-counter";
import { Reveal, RevealGroup, RevealItem } from "@/components/marketing/reveal";
import { downloadHref, totalDownloads } from "@/lib/downloads";
import { useDownloadStats } from "@/hooks/use-download-stats";
import { useI18n } from "@/lib/i18n/context";

const INSTALL_COMMAND =
  "git clone https://github.com/Raktim94/nodedr-restaurant-pos.git && cd nodedr-restaurant-pos && ./install.sh";

const channels = [
  {
    channel: "install-script" as const,
    icon: Terminal,
    titleKey: "crm.mk.install.oneClickTitle",
    descriptionKey: "crm.mk.install.oneClickDesc",
  },
  {
    channel: "docker" as const,
    icon: HardDrive,
    titleKey: "crm.mk.install.dockerTitle",
    descriptionKey: "crm.mk.install.dockerDesc",
  },
  {
    channel: "casaos" as const,
    icon: HardDrive,
    titleKey: "crm.mk.install.casaTitle",
    descriptionKey: "crm.mk.install.casaDesc",
  },
  {
    channel: "github" as const,
    icon: Github,
    titleKey: "crm.mk.install.sourceTitle",
    descriptionKey: "crm.mk.install.sourceDesc",
  },
];

function CopyCommand() {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={t("crm.mk.install.copyAria")}
      onClick={async () => {
        await navigator.clipboard.writeText(INSTALL_COMMAND);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
      className="group flex w-full max-w-xl items-center justify-between gap-3 rounded-xl border border-border/60 bg-background px-4 py-3 text-left font-mono text-[13px] text-foreground/90 transition-colors hover:border-primary/40"
    >
      <span className="truncate">{INSTALL_COMMAND}</span>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:text-foreground">
        {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      </span>
    </button>
  );
}

export function InstallSection() {
  const { t } = useI18n();
  const { data: stats } = useDownloadStats();
  const total = totalDownloads(stats);

  return (
    <section id="get-started" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
      <Reveal className="mx-auto max-w-2xl text-center">
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {t("crm.mk.install.heading")}
        </h2>
        <p className="mt-4 text-lg text-muted-foreground">
          {t("crm.mk.install.subheading")}
        </p>
      </Reveal>

      <Reveal delay={0.1} className="mt-8 flex justify-center">
        <CopyCommand />
      </Reveal>

      <RevealGroup className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {channels.map((c) => (
          <RevealItem key={c.channel}>
            <a
              href={downloadHref(c.channel)}
              className="group flex h-full flex-col rounded-2xl border border-border/60 bg-card p-6 transition-colors hover:border-primary/40"
            >
              <div className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <c.icon className="size-5" />
              </div>
              <h3 className="mt-4 text-[15px] font-semibold text-foreground">{t(c.titleKey)}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                {t(c.descriptionKey)}
              </p>
              <span className="mt-4 text-sm font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100">
                {t("crm.mk.install.continue")}
              </span>
            </a>
          </RevealItem>
        ))}
      </RevealGroup>

      <Reveal delay={0.15} className="mt-14 flex flex-col items-center gap-1 text-center">
        <p className="text-4xl font-semibold tabular-nums text-foreground sm:text-5xl">
          <AnimatedCounter value={total} />
        </p>
        <p className="text-sm text-muted-foreground">
          {t("crm.mk.install.counterLabel")}
          <a
            href="/api/v1/downloads/stats"
            className="underline underline-offset-4 hover:text-foreground"
          >
            {t("crm.mk.install.counterLink")}
          </a>
          {t("crm.mk.install.counterEnd")}
        </p>
      </Reveal>
    </section>
  );
}

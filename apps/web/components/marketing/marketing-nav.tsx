"use client";

import { Github, Menu, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { downloadHref } from "@/lib/downloads";
import { useI18n } from "@/lib/i18n/context";

const links = [
  { href: "#features", labelKey: "crm.mk.nav.features" },
  { href: "#security", labelKey: "crm.mk.nav.security" },
  { href: "#get-started", labelKey: "crm.mk.nav.getStarted" },
];

export function MarketingNav() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={30} />
          <span className="text-[15px] font-semibold tracking-tight text-foreground">
            OrderRestro
          </span>
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {t(l.labelKey)}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <a
            href={downloadHref("github")}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <Github className="size-4" />
            GitHub
          </a>
          <Button variant="ghost" size="default" nativeButton={false} render={<Link href="/login" />}>
            {t("crm.mk.signIn")}
          </Button>
          <Button variant="default" size="default" nativeButton={false} render={<Link href="/signup" />}>
            {t("crm.mk.getStartedFree")}
          </Button>
        </div>

        <button
          type="button"
          aria-label={open ? t("crm.mk.closeMenu") : t("crm.mk.openMenu")}
          aria-expanded={open}
          className="inline-flex size-9 items-center justify-center rounded-lg text-foreground md:hidden"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-border/60 px-4 pb-4 md:hidden">
          <nav className="flex flex-col gap-1 pt-2">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {t(l.labelKey)}
              </a>
            ))}
            <div className="mt-2 flex flex-col gap-2">
              <Button variant="outline" nativeButton={false} render={<Link href="/login" />}>
                {t("crm.mk.signIn")}
              </Button>
              <Button variant="default" nativeButton={false} render={<Link href="/signup" />}>
                {t("crm.mk.getStartedFree")}
              </Button>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}

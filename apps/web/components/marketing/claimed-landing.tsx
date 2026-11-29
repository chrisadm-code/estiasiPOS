"use client";

import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/context";

// Shown at "/" once this self-hosted instance already has a restaurant set
// up (see useSetupStatus / MarketingHomePage) — the full marketing pitch
// only makes sense for an unclaimed install; a live instance's public root
// should get a returning staff member to Sign in fast, with a way to reach
// the docs, not a repeat of the product's own sales page.
export function ClaimedLanding() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-full flex-col items-center justify-center px-4 py-24 text-center sm:px-6">
      <Logo size={44} />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-foreground">
        OrderRestro
      </h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        {t("crm.mk.claimed.alreadySetUp")}
      </p>
      <div className="mt-8 flex items-center gap-3">
        <Button size="lg" nativeButton={false} render={<Link href="/login" />}>
          {t("crm.mk.signIn")}
        </Button>
        <Button variant="outline" size="lg" nativeButton={false} render={<Link href="/docs" />}>
          {t("crm.mk.claimed.viewDocs")}
        </Button>
      </div>
    </div>
  );
}

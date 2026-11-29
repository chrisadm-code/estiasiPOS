"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { hasPermission, useCurrentUser } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

const TABS = [
  { labelKey: "inv.c.tabStockItems", href: "/inventory" },
  { labelKey: "inv.c.tabAreas", href: "/inventory/areas" },
  { labelKey: "inv.c.tabStockTake", href: "/inventory/stock-take" },
  { labelKey: "inv.c.tabShoppingList", href: "/inventory/shopping-list" },
  { labelKey: "inv.c.tabStockJournal", href: "/inventory/journal" },
  { labelKey: "inv.c.tabStockReport", href: "/inventory/stock-report" },
  { labelKey: "inv.c.tabRecipes", href: "/inventory/recipes" },
  { labelKey: "inv.c.tabYieldAnalysis", href: "/inventory/yield-analysis" },
  { labelKey: "inv.c.tabSuppliers", href: "/inventory/suppliers" },
  { labelKey: "inv.c.tabPurchaseOrders", href: "/inventory/purchase-orders" },
  { labelKey: "inv.c.tabProcurement", href: "/inventory/procurement" },
  { labelKey: "inv.c.tabTransfers", href: "/inventory/transfers" },
  { labelKey: "inv.c.tabWaste", href: "/inventory/waste" },
];

// Tabs a Stock Journal manager (no general inventory permission) can actually use; the rest would only show errors.
const JOURNAL_TABS = new Set(["/inventory/journal", "/inventory/waste"]);

export function InventoryTabs() {
  const { t } = useI18n();
  const pathname = usePathname();
  const { data: me } = useCurrentUser();
  const tabs = hasPermission(me?.user, "inventory.manage") ? TABS : TABS.filter((tab) => JOURNAL_TABS.has(tab.href));

  return (
    <nav aria-label={t("inv.c.inventorySections")} className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((tab) => {
        const isActive =
          tab.href === "/inventory" ? pathname === "/inventory" : pathname?.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 pb-3 text-sm font-medium transition-colors",
              isActive
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(tab.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}

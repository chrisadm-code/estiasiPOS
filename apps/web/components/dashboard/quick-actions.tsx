import { CalendarPlus, ChefHat, LayoutGrid, ShoppingCart, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/context";

const ACTIONS = [
  { href: "/pos", labelKey: "misc.qa.newOrder", icon: ShoppingCart },
  { href: "/tables", labelKey: "misc.qa.tables", icon: LayoutGrid },
  { href: "/reservations", labelKey: "misc.qa.newReservation", icon: CalendarPlus },
  { href: "/kds", labelKey: "misc.qa.kitchenDisplay", icon: ChefHat },
  { href: "/menu", labelKey: "misc.qa.menu", icon: UtensilsCrossed },
];

// One-tap jumps into the flows staff reach for most during service — sits
// right under the header so it's the first thing visible, not buried below
// the stat cards.
export function QuickActions() {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap gap-2">
      {ACTIONS.map((action) => (
        <Button key={action.href} variant="outline" size="sm" nativeButton={false} render={<Link href={action.href} />}>
          <action.icon className="h-4 w-4" />
          {t(action.labelKey)}
        </Button>
      ))}
    </div>
  );
}

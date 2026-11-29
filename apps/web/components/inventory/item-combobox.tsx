"use client";

import { useMemo } from "react";
import { type SearchOption, SearchSelect } from "@/components/ui/search-select";
import type { StockItem } from "@/hooks/use-stock-journal";
import { useI18n } from "@/lib/i18n/context";

const KIND_LABEL_KEY = { PURCHASED: "inv.c.kindRawMaterials", PREPARED: "inv.c.kindFinishedProducts" } as const;
/** Menu items without a stock item yet are offered with this id prefix; choosing one asks to link it first. */
export const MENU_PREFIX = "menu:";

/** Stock items as searchable picker options: raw materials first, then finished products, with stock on hand beside each name. */
export function stockItemOptions(items: StockItem[], t: (key: string, vars?: Record<string, string | number>) => string): SearchOption[] {
  return [...items]
    .sort((a, b) => {
      const ma = a.id.startsWith(MENU_PREFIX);
      const mb = b.id.startsWith(MENU_PREFIX);
      if (ma !== mb) return ma ? 1 : -1;
      return a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "PURCHASED" ? -1 : 1;
    })
    .map((i) => i.id.startsWith(MENU_PREFIX)
      ? { value: i.id, label: i.name, hint: i.category ?? undefined, aside: t("inv.c.asideMenuItem"), group: t("inv.c.groupMenuItems") }
      : {
      value: i.id,
      label: i.name,
      hint: i.category ?? undefined,
      aside: `${i.currentStock} ${i.unit.toLowerCase()}`,
      warn: Number(i.currentStock) <= 0,
      group: t(KIND_LABEL_KEY[i.kind]),
    });
}

/**
 * Searchable stock-item picker. Click shows every item; type to narrow by name or category.
 * Shows what is in stock beside each name so the cook picks the right one.
 */
export function ItemCombobox({
  items,
  value,
  onChange,
  label,
  invalid,
  describedBy,
  autoFocus,
  id,
  placeholder,
}: {
  items: StockItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  id?: string;
  placeholder?: string;
}) {
  const { t } = useI18n();
  const options = useMemo(() => stockItemOptions(items, t), [items, t]);
  return (
    <SearchSelect
      id={id}
      options={options}
      value={value}
      onChange={onChange}
      aria-label={label}
      aria-describedby={describedBy}
      invalid={invalid}
      autoFocus={autoFocus}
      placeholder={placeholder ?? t("inv.c.searchItems")}
      emptyText={t("inv.c.noItemMatches")}
    />
  );
}

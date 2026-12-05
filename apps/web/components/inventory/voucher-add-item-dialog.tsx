"use client";

import type { IngredientUnit } from "@estiasipos-restaurant/types";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/search-select";
import { useCategories } from "@/hooks/use-menu";
import { api, ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { useI18n } from "@/lib/i18n/context";

const UNITS: IngredientUnit[] = ["KG", "G", "L", "ML", "PIECE", "DOZEN", "PACK", "BOX"];

/**
 * Creates a stock item without leaving the Stock Journal voucher. A finished product can also be put on the POS menu
 * right away; then the operator must type the selling price (tax-inclusive) and the tax rate, and choose the menu
 * category: none of these are guessed. The menu entry is linked to the stock item, so each sale deducts it.
 */
export function VoucherAddItemDialog({ branchId, kind, existing, open, onOpenChange, onCreated }: {
  branchId: string | null;
  kind: "PURCHASED" | "PREPARED";
  /** An existing finished product to put on the POS menu: no stock item is created, only the menu entry. */
  existing?: { id: string; name: string; unit: IngredientUnit };
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (id: string) => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: categories } = useCategories(branchId);
  const finished = kind === "PREPARED";
  const [name, setName] = useState(existing?.name ?? "");
  const [unit, setUnit] = useState<IngredientUnit>(existing?.unit ?? (finished ? "PIECE" : "KG"));
  // A finished product is made to be sold, so it goes onto the POS menu unless the operator unticks this.
  const [onMenu, setOnMenu] = useState(!!existing || finished);
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("");
  const [tax, setTax] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError(t("inv.c.typeItemName"));
    if (finished && onMenu) {
      if (!categoryId) return setError(t("inv.c.chooseMenuCategory"));
      if (price.trim() === "" || !(Number(price) >= 0)) return setError(t("inv.c.typeSellingPrice"));
      if (tax.trim() === "" || !(Number(tax) >= 0) || Number(tax) > 100) return setError(t("inv.c.typeTaxRate"));
    }
    setBusy(true);
    let id = existing?.id ?? "";
    if (!existing) {
      try {
        const ing = await api.post<{ id: string }>(`/inventory/ingredients?branchId=${branchId}`, { name: name.trim(), unit, kind, reorderLevel: 0, isActive: true, conversions: [] });
        id = ing.id;
      } catch (err) {
        setBusy(false);
        return setError(err instanceof ApiError ? err.message : t("inv.c.couldNotAddItemNothingSaved"));
      }
    }
    if (finished && onMenu) {
      try {
        const m = await api.post<{ id: string }>(`/menu/items?branchId=${branchId}`, { categoryId, name: name.trim(), price: Number(price), taxRatePercent: Number(tax), isVeg: true });
        await api.patch(`/inventory/menu-items/${m.id}/tracking?branchId=${branchId}`, { inventoryTracking: "DIRECT", stockIngredientId: id, stockQuantityPerSale: 1 });
        void qc.invalidateQueries({ queryKey: ["menu"] });
      } catch (err) {
        // The stock item exists and is usable in the voucher; only the menu entry is missing.
        setBusy(false);
        onCreated(id);
        onOpenChange(false);
        toast.error(t("inv.c.addedToStockNotMenu", { name: name.trim(), error: err instanceof ApiError ? `: ${err.message}` : "" }));
        return;
      }
    }
    void qc.invalidateQueries({ queryKey: ["stock-items", branchId] });
    void qc.invalidateQueries({ queryKey: ["inventory", "ingredients", branchId] });
    setBusy(false);
    onCreated(id);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{existing ? t("inv.c.putOnMenuTitle", { name: existing.name }) : finished ? t("inv.c.addMenuItem") : t("inv.c.addInventoryItem")}</DialogTitle>
            <DialogDescription>{existing ? t("inv.c.putOnMenuDescription") : finished ? t("inv.c.addMenuItemDescription") : t("inv.c.addInventoryItemDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5"><Label htmlFor="va-name">{t("inv.c.name")}</Label><Input id="va-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required readOnly={!!existing} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="va-unit">{t("inv.c.stockUnit")}</Label>
            <SearchSelect id="va-unit" value={unit} disabled={!!existing} onChange={(v) => v && setUnit(v as IngredientUnit)} options={UNITS.map((u) => ({ value: u, label: u }))} />
          </div>
          {finished && (
            <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
              {!existing && <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={onMenu} onChange={(e) => setOnMenu(e.target.checked)} /> {t("inv.c.alsoSellOnMenu")}</label>}
              {onMenu && (
                <>
                  <div className="flex flex-col gap-1.5"><Label htmlFor="va-cat">{t("inv.c.menuCategory")}</Label>
                    <SearchSelect id="va-cat" value={categoryId} onChange={setCategoryId} placeholder={t("inv.c.chooseCategory")} emptyText={t("inv.c.noCategoryMatches")} options={(categories ?? []).map((c) => ({ value: c.id, label: c.name }))} />
                    {categories?.length === 0 && <p className="text-xs text-destructive">{t("inv.c.noMenuCategories")}</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5"><Label htmlFor="va-price">{t("inv.c.sellingPriceTaxIncluded")}</Label><Input id="va-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required /></div>
                    <div className="flex flex-col gap-1.5"><Label htmlFor="va-tax">{t("inv.c.taxRatePercent")}</Label><Input id="va-tax" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} placeholder={t("inv.c.taxRatePlaceholder")} required /></div>
                  </div>
                  <p className="text-xs text-muted-foreground">{t("inv.c.eachSaleTakesOne", { unit: unit.toLowerCase() })}</p>
                </>
              )}
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t("inv.c.cancel")}</Button>
            <Button type="submit" disabled={busy}>{busy ? t("inv.c.adding") : existing ? t("inv.c.putOnPosMenu") : finished ? t("inv.c.addMenuItem") : t("inv.c.addInventoryItem")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

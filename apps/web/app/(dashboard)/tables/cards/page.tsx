"use client";

import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useBranch } from "@/hooks/use-branch";
import { useFloors } from "@/hooks/use-tables";
import { useI18n } from "@/lib/i18n/context";
import { toast } from "@/lib/toast";

// One card per table: the QR code to print, and the link to write onto the table's NFC card. The QR and the
// NFC card open the SAME link, so a guest who cannot read NFC can scan, and the reverse.
export default function TableCardsPage() {
  const { t } = useI18n();
  const { branchId } = useBranch();
  const { data: floors, isLoading } = useFloors(branchId, true);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const tables = (floors ?? []).flatMap((f) => f.tables.map((tb) => ({ ...tb, floorName: f.name })));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-[32px] font-semibold tracking-tight text-foreground">{t("tables.cardsTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("tables.cardsSubtitle")}</p>
        </div>
        <Button onClick={() => window.print()}>{t("tables.print")}</Button>
      </div>
      <Card className="p-4 text-sm text-muted-foreground print:hidden">
        <p className="font-medium text-foreground">{t("tables.nfcWritingTitle")}</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          <li>{t("tables.nfcWritingStep1")}</li>
          <li>{t("tables.nfcWritingStep2")}</li>
          <li>{t("tables.nfcWritingStep3")}</li>
        </ol>
        <p className="mt-2">{t("tables.nfcNotice")}</p>
      </Card>
      {isLoading ? <p className="text-sm text-muted-foreground">{t("tables.loading")}</p> : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3">
          {tables.map((tb) => {
            const url = tb.qrToken ? `${origin}/order/${tb.qrToken}` : null;
            return (
              <li key={tb.id} className="break-inside-avoid">
                <Card className="flex flex-col items-center gap-3 p-4 text-center">
                  <p className="text-xl font-semibold">{t("tables.tableNumberHeading", { number: tb.number })}</p>
                  <p className="text-xs text-muted-foreground">{tb.floorName}</p>
                  {url ? (
                    <>
                      <div className="rounded-xl bg-white p-2"><QRCodeSVG value={url} size={150} level="M" /></div>
                      <p className="text-sm">{t("tables.scanOrTapToOrder")}</p>
                      <div className="flex w-full items-center gap-1 print:hidden">
                        <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label={t("tables.linkForTableAria", { number: tb.number })} className="min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2 py-1 text-xs" />
                        <Button size="xs" variant="outline" onClick={() => { void navigator.clipboard?.writeText(url); toast.success(t("tables.linkCopiedToast")); }}>{t("tables.copy")}</Button>
                      </div>
                    </>
                  ) : <p className="text-xs text-destructive">{t("tables.noQrYetOpenEditor")}</p>}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

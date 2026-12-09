"use client";

import { use } from "react";
import { KioskApp } from "@/components/kiosk/kiosk-app";
import { I18nProvider } from "@/lib/i18n/context";

export default function KioskPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  // Starts in English and stays independent of the staff UI's saved language.
  // The guest can still switch to the kiosk's other offered language with the
  // in-page switcher (see LOCALES_SHOWN in kiosk-header.tsx); the pick is not
  // persisted, so the next customer starts in English again.
  return (
    <I18nProvider fixedLocale="en">
      <KioskApp token={token} />
    </I18nProvider>
  );
}

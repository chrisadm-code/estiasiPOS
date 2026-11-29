"use client";

import {
  ArrowDown,
  ArrowRight,
  ChefHat,
  CircleCheck,
  Cloud,
  CloudOff,
  Database,
  Globe2,
  Laptop,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Wifi,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/context";

const scenarios = [
  {
    id: "waiter",
    labelKey: "crm.mk.walkthrough.waiterLabel",
    icon: Smartphone,
    titleKey: "crm.mk.walkthrough.waiterTitle",
    statusKey: "crm.mk.walkthrough.waiterStatus",
    stepKeys: [
      "crm.mk.walkthrough.waiterStep1",
      "crm.mk.walkthrough.waiterStep2",
      "crm.mk.walkthrough.waiterStep3",
      "crm.mk.walkthrough.waiterStep4",
      "crm.mk.walkthrough.waiterStep5",
      "crm.mk.walkthrough.waiterStep6",
    ],
  },
  {
    id: "kitchen",
    labelKey: "crm.mk.walkthrough.kitchenLabel",
    icon: ChefHat,
    titleKey: "crm.mk.walkthrough.kitchenTitle",
    statusKey: "crm.mk.walkthrough.kitchenStatus",
    stepKeys: [
      "crm.mk.walkthrough.kitchenStep1",
      "crm.mk.walkthrough.kitchenStep2",
      "crm.mk.walkthrough.kitchenStep3",
      "crm.mk.walkthrough.kitchenStep4",
    ],
  },
  {
    id: "owner",
    labelKey: "crm.mk.walkthrough.ownerLabel",
    icon: Globe2,
    titleKey: "crm.mk.walkthrough.ownerTitle",
    statusKey: "crm.mk.walkthrough.ownerStatus",
    stepKeys: [
      "crm.mk.walkthrough.ownerStep1",
      "crm.mk.walkthrough.ownerStep2",
      "crm.mk.walkthrough.ownerStep3",
      "crm.mk.walkthrough.ownerStep4",
    ],
  },
  {
    id: "internet",
    labelKey: "crm.mk.walkthrough.internetLabel",
    icon: CloudOff,
    titleKey: "crm.mk.walkthrough.internetTitle",
    statusKey: "crm.mk.walkthrough.internetStatus",
    stepKeys: [
      "crm.mk.walkthrough.internetStep1",
      "crm.mk.walkthrough.internetStep2",
      "crm.mk.walkthrough.internetStep3",
      "crm.mk.walkthrough.internetStep4",
    ],
  },
  {
    id: "phone",
    labelKey: "crm.mk.walkthrough.phoneLabel",
    icon: Smartphone,
    titleKey: "crm.mk.walkthrough.phoneTitle",
    statusKey: "crm.mk.walkthrough.phoneStatus",
    stepKeys: [
      "crm.mk.walkthrough.phoneStep1",
      "crm.mk.walkthrough.phoneStep2",
      "crm.mk.walkthrough.phoneStep3",
      "crm.mk.walkthrough.phoneStep4",
    ],
  },
  {
    id: "windows",
    labelKey: "crm.mk.walkthrough.windowsLabel",
    icon: Laptop,
    titleKey: "crm.mk.walkthrough.windowsTitle",
    statusKey: "crm.mk.walkthrough.windowsStatus",
    stepKeys: [
      "crm.mk.walkthrough.windowsStep1",
      "crm.mk.walkthrough.windowsStep2",
      "crm.mk.walkthrough.windowsStep3",
      "crm.mk.walkthrough.windowsStep4",
    ],
  },
] as const;

export function ArchitectureWalkthrough() {
  const { t } = useI18n();
  const [activeId, setActiveId] = useState<(typeof scenarios)[number]["id"]>("waiter");
  const [currentStep, setCurrentStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const active = scenarios.find((scenario) => scenario.id === activeId)!;

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentStep((step) => (step + 1) % active.stepKeys.length);
    }, 1100);
    return () => window.clearInterval(timer);
  }, [active.stepKeys.length, isPlaying]);

  return (
    <section id="how-it-works" className="border-y border-[#d6d0c1] bg-[#f7f3e9] px-4 py-16 sm:px-6 sm:py-24">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#d6d0c1] bg-white/70 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#075056]">
            <span className="size-1.5 rounded-full bg-[#c62646]" />
            {t("crm.mk.walkthrough.badge")}
          </div>
          <h2 className="mt-5 text-3xl font-semibold tracking-tight text-[#102f32] sm:text-4xl lg:text-5xl">
            {t("crm.mk.walkthrough.heading")}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#536466] sm:text-lg">
            {t("crm.mk.walkthrough.subheading")}
          </p>
        </div>

        <div role="tablist" aria-label={t("crm.mk.walkthrough.tabsAria")} className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {scenarios.map((scenario) => {
            const Icon = scenario.icon;
            const selected = scenario.id === activeId;
            return (
              <button
                key={scenario.id}
                type="button"
                role="tab"
                id={`scenario-${scenario.id}`}
                aria-controls="walkthrough-panel"
                aria-selected={selected}
                onClick={() => {
                  setActiveId(scenario.id);
                  setCurrentStep(0);
                  setIsPlaying(true);
                }}
                className={`flex min-h-12 items-center justify-start gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold leading-tight transition-colors sm:min-h-14 sm:text-sm ${
                  selected
                    ? "border-[#075056] bg-[#075056] text-[#fff9ed] shadow-sm"
                    : "border-[#d6d0c1] bg-white/70 text-[#3d5355] hover:border-[#075056]/50 hover:bg-white"
                }`}
              >
                <Icon className={`size-4 shrink-0 ${selected ? "text-[#f4cfaa]" : "text-[#075056]"}`} aria-hidden="true" />
                <span>{t(scenario.labelKey)}</span>
              </button>
            );
          })}
        </div>

        <div id="walkthrough-panel" role="tabpanel" aria-labelledby={`scenario-${active.id}`} tabIndex={0} className="mt-5 grid items-stretch gap-4 outline-none focus-visible:ring-2 focus-visible:ring-[#c62646] lg:grid-cols-[0.92fr_1.08fr] lg:gap-5">
          <div className="rounded-3xl border border-[#164a4d] bg-[#073a3e] p-4 text-[#fff9ed] shadow-[0_24px_60px_-32px_rgba(3,39,42,0.65)] sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#b9d3cc]">{t("crm.mk.walkthrough.networkLabel")}</p>
                <p className="mt-1 text-sm font-medium text-[#fff9ed]">{t("crm.mk.walkthrough.wifiLabel")}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-[#d9e8e2]">
                <Wifi className="size-3.5" aria-hidden="true" /> {t("crm.mk.walkthrough.local")}
              </span>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
              <DeviceCard icon={Smartphone} label={t("crm.mk.walkthrough.waiterPhone")} />
              <DeviceCard icon={ChefHat} label={t("crm.mk.walkthrough.kitchenDisplay")} />
              <DeviceCard icon={Monitor} label={t("crm.mk.walkthrough.counterScreen")} />
            </div>

            <div className="flex justify-center py-2.5 text-[#9dc2b8]">
              <ArrowDown className="size-4" aria-hidden="true" />
            </div>

            <div className="rounded-2xl border border-[#77aaa0]/35 bg-[#0b4c50] p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f2d9b7] text-[#075056]">
                  <Laptop className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t("crm.mk.walkthrough.server")}</p>
                  <p className="mt-0.5 text-xs text-[#c1dad2]">OrderRestro · port 1995</p>
                </div>
                <span className="size-2 rounded-full bg-[#80d6a7] shadow-[0_0_12px_rgba(128,214,167,0.8)]" aria-label={t("crm.mk.walkthrough.serverActive")} />
              </div>
              <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-3 text-xs text-[#c1dad2]">
                <Database className="size-4 shrink-0" aria-hidden="true" />
                <span>{t("crm.mk.walkthrough.dbStays")}</span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#032e32]/70 px-3 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#d4e6df]"><CircleCheck className="size-3.5 text-[#f1cba3]" /> {t("crm.mk.walkthrough.privateDb")}</span>
              <span className="text-[#b9d3cc]">{t("crm.mk.walkthrough.internetOptional")}</span>
            </div>
          </div>

          <div className="rounded-3xl border border-[#e1dbce] bg-white p-5 shadow-[0_18px_50px_-36px_rgba(16,47,50,0.45)] sm:p-7 lg:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e9f2ee] px-2.5 py-1 text-[11px] font-semibold text-[#075056]">
                {active.id === "owner" ? <Cloud className="size-3.5" /> : <Wifi className="size-3.5" />}
                {t(active.statusKey)}
              </span>
            </div>
            <h3 className="mt-4 text-xl font-semibold leading-snug tracking-tight text-[#102f32] sm:text-2xl">{t(active.titleKey)}</h3>
            <ol className="mt-5 space-y-0">
              {active.stepKeys.map((stepKey, index) => (
                <li key={stepKey} className="relative flex gap-3 pb-4 last:pb-0 sm:gap-4">
                  {index < active.stepKeys.length - 1 && <span aria-hidden="true" className="absolute left-[15px] top-8 h-[calc(100%-1.25rem)] w-px bg-[#e0e7e1]" />}
                  <span className={`relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${index === currentStep ? "bg-[#c62646] text-white" : "bg-[#edf3ef] text-[#075056]"}`}>
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <p className={`pt-1 text-sm leading-relaxed transition-colors ${index === currentStep ? "font-medium text-[#173c3e]" : "text-[#536466]"}`}>{t(stepKey)}</p>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex items-center gap-2 border-t border-[#ece8df] pt-4">
              <span className="mr-auto text-xs font-medium text-[#657272]">{t("crm.mk.walkthrough.step", { current: currentStep + 1, total: active.stepKeys.length })}</span>
              <button
                type="button"
                onClick={() => setIsPlaying((playing) => !playing)}
                aria-label={isPlaying ? t("crm.mk.walkthrough.pauseAria") : t("crm.mk.walkthrough.playAria")}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#d6d0c1] px-3 text-xs font-semibold text-[#173c3e] transition-colors hover:bg-[#f7f3e9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c62646]"
              >
                {isPlaying ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
                {isPlaying ? t("crm.mk.walkthrough.pause") : t("crm.mk.walkthrough.play")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCurrentStep(0);
                  setIsPlaying(true);
                }}
                aria-label={t("crm.mk.walkthrough.replayAria")}
                className="inline-flex size-10 items-center justify-center rounded-lg border border-[#d6d0c1] text-[#173c3e] transition-colors hover:bg-[#f7f3e9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c62646]"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-6 rounded-2xl border border-[#e4dcc9] bg-[#faf7ef] p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f4e6d7] text-[#9d273e]">
                  <ShieldCheck className="size-4.5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#173c3e]">{t("crm.mk.walkthrough.onePortTitle")}</p>
                  <p className="mt-1 text-sm leading-relaxed text-[#5b6968]">
                    {t("crm.mk.walkthrough.onePortBody")}
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-5 flex items-center gap-2 text-xs font-medium text-[#496567]">
              <Tablet className="size-4" aria-hidden="true" />
              <span>{t("crm.mk.walkthrough.syncBody")}</span>
              <ArrowRight className="ml-auto size-4 shrink-0 text-[#c62646]" aria-hidden="true" />
            </div>
          </div>
        </div>

        <p className="mx-auto mt-5 max-w-3xl text-center text-xs leading-relaxed text-[#657272] sm:text-sm">
          {t("crm.mk.walkthrough.footnote")}
        </p>
      </div>
    </section>
  );
}

function DeviceCard({ icon: Icon, label }: { icon: typeof Smartphone; label: string }) {
  return (
    <div className="flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-1.5 py-3 text-center sm:min-h-[86px]">
      <Icon className="size-5 text-[#f2d9b7]" aria-hidden="true" />
      <span className="text-[10px] font-medium leading-tight text-[#dce9e3] sm:text-xs">{label}</span>
    </div>
  );
}

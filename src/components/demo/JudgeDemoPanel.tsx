"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { DEMO_VENDOR_WAYPOINTS, type DemoWaypoint } from "@/lib/geo";

interface JudgeDemoPanelProps {
  onStepped?: (waypoint: DemoWaypoint, step: number) => void;
  onReset?: (waypoint: DemoWaypoint) => void;
  onToast: (message: string) => void;
  className?: string;
}

export default function JudgeDemoPanel({
  onStepped,
  onReset,
  onToast,
  className = "",
}: JudgeDemoPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [busy, setBusy] = useState<"step" | "reset" | null>(null);

  async function handleStep() {
    setBusy("step");
    try {
      const res = await fetch("/api/demo/step", { method: "POST" });
      const json = (await res.json()) as {
        step?: number;
        waypoint?: DemoWaypoint;
        error?: string;
      };
      if (!res.ok || json.step === undefined || !json.waypoint) {
        onToast(json.error ?? "Gagal menggerakkan gerobak demo.");
        return;
      }
      setCurrentStep(json.step);
      onStepped?.(json.waypoint, json.step);
      onToast(
        `Bakso Pak Budi → Langkah ${json.step}: ${json.waypoint.label}`
      );
    } catch {
      onToast("Gangguan jaringan.");
    } finally {
      setBusy(null);
    }
  }

  async function handleReset() {
    setBusy("reset");
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      const json = (await res.json()) as {
        step?: number;
        waypoint?: DemoWaypoint;
        error?: string;
      };
      if (!res.ok || !json.waypoint) {
        onToast(json.error ?? "Gagal mereset demo.");
        return;
      }
      setCurrentStep(0);
      onReset?.(json.waypoint);
      onToast("Demo direset ke Langkah 0 (UDINUS, ~555 m).");
    } catch {
      onToast("Gangguan jaringan.");
    } finally {
      setBusy(null);
    }
  }

  const activeWaypoint = DEMO_VENDOR_WAYPOINTS[currentStep];

  return (
    <aside
      aria-label="Mode Demo Juri"
      className={`fixed right-3 bottom-[316px] z-20 w-[224px] rounded-2xl border border-[#00AA13]/40 bg-white/95 shadow-lg backdrop-blur md:right-5 md:bottom-[138px] ${className}`}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      >
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#00AA13]">
          <Sparkles className="h-3.5 w-3.5" />
          Mode Demo Juri
        </span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5 text-[#475569]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[#475569]" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-[#E2E8F0] px-3 pb-3 pt-2.5 space-y-2">
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1.5">
            <p className="text-[10px] font-bold text-[#475569]">
              Langkah {currentStep}/4 • Bakso Pak Budi
            </p>
            <p className="truncate text-xs font-bold text-[#0F172A]">
              {activeWaypoint?.label ?? "UDINUS"}
            </p>
          </div>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleStep()}
            className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#00AA13] px-3 text-xs font-bold text-white hover:bg-[#00880F] disabled:opacity-60"
          >
            {busy === "step" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            Gerakkan Gerobak (+1)
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleReset()}
            className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#475569] hover:bg-slate-50 hover:text-[#0F172A] disabled:opacity-60"
          >
            {busy === "reset" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            Reset Demo
          </button>
        </div>
      )}
    </aside>
  );
}

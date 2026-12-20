"use client";

import type { ThemePalette } from "../lib/presentation/palette";
import { ShellMenu } from "./ShellMenu";

interface ActionBarProps {
  currentViewLabel: string;
  sharePath: string;
  onGlobe?: () => void;
  themePalette: ThemePalette;
}

export function ActionBar({
  currentViewLabel,
  sharePath,
  onGlobe,
  themePalette
}: ActionBarProps) {
  return (
    <header
      data-testid="layout-action-bar"
      className="relative hidden items-center justify-between gap-4 border-b px-5 xl:flex"
      style={{
        borderColor: themePalette.borderSubtle,
        background: `linear-gradient(180deg, ${themePalette.surfacePanelElevated} 0%, ${themePalette.surfacePanel} 100%)`,
        boxShadow: "0 1px 0 rgba(255,255,255,0.03) inset"
      }}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px"
        style={{
          background: `linear-gradient(90deg, transparent, ${themePalette.accent}88, transparent)`
        }}
      />

      <div className="flex min-w-0 items-center gap-4">
        <h1 className="shrink-0 text-xl font-semibold tracking-[0.05em] text-white">日本レジリエンス地図</h1>
        <span aria-hidden="true" className="h-5 w-px" style={{ background: themePalette.borderStrong }} />
        <p className="truncate text-[0.78rem] font-medium" style={{ color: themePalette.textMuted }}>
          {currentViewLabel}
        </p>
      </div>

      <div className="flex items-center gap-5">
        {onGlobe && (
          <div className="flex rounded-full border border-slate-500 text-sm">
            <span className="rounded-full bg-white px-5 py-1.5 text-slate-950">2D</span>
            <button onClick={onGlobe} className="rounded-full px-5 py-1.5 hover:bg-white/10">3D</button>
          </div>
        )}
        <ShellMenu sharePath={sharePath} themePalette={themePalette} />
      </div>
    </header>
  );
}

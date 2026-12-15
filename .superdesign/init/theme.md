# Theme & Design System

## Part 1 — Compact Token Summary
- **Style:** Apple Liquid Glass (iOS 26) — Light cool-platinum depth & OLED pure-black Dark Mode.
- **Fonts:**
  - UI: `"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`
  - Brand Lockup: `"Plus Jakarta Sans"` (500 / 800)
  - Client Title (GF Elite): `"Allo"` (800, italic, `-0.03em`)
- **Light Mode Tokens (`:root`):**
  - Canvas: `#e6ebf2` with soft ambient radial washes (slate-blue, steel, whisper emerald)
  - Glass Surface: `rgba(255,255,255,0.72)` (`blur(28px-44px) saturate(195%-220%)`)
  - Primary Ink: `#0f1115`, Secondary: `#475569`, Tertiary: `#5b6b80`
  - Borders: `rgba(15,23,42,0.11)`, Dividers: `rgba(15,23,42,0.085)`
- **OLED Dark Mode Tokens (`:root[data-theme="dark"]`):**
  - Canvas: `#000000` with subtle obsidian/emerald ambient pools
  - Glass Surface: `rgba(24,24,28,0.64)`
  - Primary Ink: `#ffffff`, Secondary: `#9aa6b8`, Tertiary: `#64748b`
  - Borders: `rgba(255,255,255,0.11)`
- **Accents:** Emerald `#10B981` (Building Now live dot & brand period), Sky `#0EA5E9` (Swipe Reply), Rose `#F43F5E` (Delete / Bug).
- **Radii:** Cards `20px-24px`, Grouped Containers `22px`, Pills `9999px`, Bottom Sheet `32px`.
- **Breakpoints:** Mobile folded `< 768px`, iPhone Duo / Split-View `>= 768px` & `@media (horizontal-viewport-segments: 2)`, Admin Console `max-w-3xl` (768px).

## Part 2 — Raw Source (`src/index.css`)

```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));

:root {
  color-scheme: light;
  --bg-canvas: #e6ebf2;
  --bg-ambient-1: rgba(142, 174, 224, 0.44);
  --bg-ambient-2: rgba(176, 190, 214, 0.48);
  --bg-ambient-3: rgba(16, 185, 129, 0.14);
  --bg-ambient-4: rgba(203, 213, 225, 0.52);

  /* Apple Liquid Glass (Light — grounded cool-platinum depth) */
  --glass-surface: rgba(255, 255, 255, 0.72);
  --glass-surface-strong: rgba(255, 255, 255, 0.84);
  --glass-surface-hover: rgba(255, 255, 255, 0.88);
  --glass-hero: rgba(255, 255, 255, 0.84);
  --glass-header: rgba(230, 235, 242, 0.72);
  --glass-sheet: rgba(248, 250, 253, 0.9);
  --glass-well: rgba(15, 23, 42, 0.09);
  --glass-thumb: rgba(255, 255, 255, 0.96);
  --glass-subtle: rgba(15, 23, 42, 0.055);
  --glass-border: rgba(255, 255, 255, 0.96);
  --glass-border-outer: rgba(15, 23, 42, 0.11);
  --glass-divider: rgba(15, 23, 42, 0.085);
  --glass-sheen: linear-gradient(
    180deg,
    rgba(255, 255, 255, 0.78) 0%,
    rgba(255, 255, 255, 0.18) 46%,
    rgba(226, 232, 240, 0.24) 100%
  );
  --glass-hero-sheen: linear-gradient(
    145deg,
    rgba(16, 185, 129, 0.14) 0%,
    rgba(255, 255, 255, 0.74) 40%,
    rgba(226, 232, 240, 0.34) 100%
  );
  --glass-shadow:
    0 10px 28px rgba(15, 23, 42, 0.08),
    0 2px 6px rgba(15, 23, 42, 0.05),
    inset 0 1.5px 0 rgba(255, 255, 255, 0.98),
    inset 0 -1px 0 rgba(15, 23, 42, 0.04);
  --glass-hero-shadow:
    0 16px 38px rgba(15, 23, 42, 0.11),
    0 4px 12px rgba(16, 185, 129, 0.1),
    inset 0 1.5px 0 rgba(255, 255, 255, 1),
    inset 0 -1px 0 rgba(16, 185, 129, 0.12);
  --glass-pill-shadow:
    0 18px 42px rgba(15, 23, 42, 0.16),
    0 4px 12px rgba(15, 23, 42, 0.08),
    inset 0 1.5px 0 rgba(255, 255, 255, 1),
    inset 0 -1px 0 rgba(15, 23, 42, 0.06);
  --glass-thumb-shadow:
    0 3px 10px rgba(15, 23, 42, 0.14),
    0 1px 2px rgba(15, 23, 42, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 1);
  --glass-fade-bottom: linear-gradient(
    to top,
    rgba(230, 235, 242, 0.98) 0%,
    rgba(230, 235, 242, 0.68) 55%,
    rgba(230, 235, 242, 0) 100%
  );

  --text-primary: #0f1115;
  --text-secondary: #475569;
  --text-tertiary: #5b6b80;
  --border-hairline: rgba(15, 23, 42, 0.1);
  --accent-ink: #111113;
  --accent-ink-fg: #ffffff;
  --wordmark-gradient: linear-gradient(
    180deg,
    #090b0f 0%,
    #1e2430 46%,
    #475569 100%
  );
  --wordmark-shadow: drop-shadow(0 1px 0 rgba(255, 255, 255, 0.78));
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --bg-canvas: #000000;
  --bg-ambient-1: rgba(56, 84, 132, 0.24);
  --bg-ambient-2: rgba(52, 56, 68, 0.28);
  --bg-ambient-3: rgba(16, 185, 129, 0.13);
  --bg-ambient-4: rgba(245, 158, 11, 0.05);

  /* Apple Liquid Glass (OLED Dark) */
  --glass-surface: rgba(24, 24, 28, 0.64);
  --glass-surface-strong: rgba(28, 28, 33, 0.78);
  --glass-surface-hover: rgba(38, 38, 44, 0.78);
  --glass-hero: rgba(24, 28, 29, 0.74);
  --glass-header: rgba(0, 0, 0, 0.58);
  --glass-sheet: rgba(22, 22, 26, 0.86);
  --glass-well: rgba(44, 44, 48, 0.68);
  --glass-thumb: rgba(255, 255, 255, 0.16);
  --glass-subtle: rgba(255, 255, 255, 0.065);
  --glass-border: rgba(255, 255, 255, 0.2);
  --glass-border-outer: rgba(255, 255, 255, 0.11);
  --glass-divider: rgba(255, 255, 255, 0.08);
  --glass-sheen: linear-gradient(
    180deg,
    rgba(255, 255, 255, 0.11) 0%,
    rgba(255, 255, 255, 0.015) 45%,
    rgba(255, 255, 255, 0.04) 100%
  );
  --glass-hero-sheen: linear-gradient(
    145deg,
    rgba(16, 185, 129, 0.16) 0%,
    rgba(255, 255, 255, 0.08) 42%,
    rgba(255, 255, 255, 0.02) 100%
  );
  --glass-shadow:
    0 6px 24px rgba(0, 0, 0, 0.55),
    inset 0 1px 0.75px rgba(255, 255, 255, 0.2),
    inset 0 -0.5px 0 rgba(255, 255, 255, 0.05);
  --glass-hero-shadow:
    0 12px 34px rgba(0, 0, 0, 0.65),
    0 0 0 0.5px rgba(16, 185, 129, 0.22),
    inset 0 1.25px 0.75px rgba(255, 255, 255, 0.24),
    inset 0 -0.75px 0.5px rgba(16, 185, 129, 0.12);
  --glass-pill-shadow:
    0 16px 40px rgba(0, 0, 0, 0.76),
    inset 0 1.25px 0.75px rgba(255, 255, 255, 0.26),
    inset 0 -1px 1px rgba(255, 255, 255, 0.06);
  --glass-thumb-shadow:
    0 2px 10px rgba(0, 0, 0, 0.48),
    inset 0 1px 0.75px rgba(255, 255, 255, 0.28);
  --glass-fade-bottom: linear-gradient(
    to top,
    rgba(0, 0, 0, 0.96) 0%,
    rgba(0, 0, 0, 0.6) 55%,
    rgba(0, 0, 0, 0) 100%
  );

  --text-primary: #ffffff;
  --text-secondary: #9aa6b8;
  --text-tertiary: #64748b;
  --border-hairline: rgba(255, 255, 255, 0.1);
  --accent-ink: #ffffff;
  --accent-ink-fg: #050507;
  --wordmark-gradient: linear-gradient(
    180deg,
    #ffffff 0%,
    #e2e8f0 52%,
    #8c9ab0 100%
  );
  --wordmark-shadow: drop-shadow(0 1px 10px rgba(255, 255, 255, 0.14));
}

* {
  -webkit-tap-highlight-color: transparent;
}

html,
body {
  margin: 0;
  padding: 0;
  background-color: var(--bg-canvas);
  color: var(--text-primary);
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  overscroll-behavior-y: none;
}

/* Rich ambient refraction canvas so Liquid Glass catches real depth */
.liquid-canvas {
  position: relative;
  min-height: 100dvh;
  background-color: var(--bg-canvas);
  background-image:
    radial-gradient(66% 42% at 14% 2%, var(--bg-ambient-1), transparent 72%),
    radial-gradient(58% 36% at 90% 10%, var(--bg-ambient-2), transparent 70%),
    radial-gradient(52% 34% at 84% 88%, var(--bg-ambient-4), transparent 72%),
    radial-gradient(56% 36% at 24% 96%, var(--bg-ambient-3), transparent 74%);
  background-attachment: fixed;
}

/* iOS Grouped Liquid Glass Container */
.liquid-glass-group {
  background-color: var(--glass-surface);
  background-image: var(--glass-sheen);
  backdrop-filter: blur(30px) saturate(200%);
  -webkit-backdrop-filter: blur(30px) saturate(200%);
  border: 1px solid var(--glass-border-outer);
  box-shadow: var(--glass-shadow);
  overflow: hidden;
}

/* Elevated Liquid Glass Hero Card (Building Now) */
.liquid-glass-hero {
  background-color: var(--glass-hero);
  background-image: var(--glass-hero-sheen);
  backdrop-filter: blur(34px) saturate(210%);
  -webkit-backdrop-filter: blur(34px) saturate(210%);
  border: 1px solid var(--glass-border-outer);
  box-shadow: var(--glass-hero-shadow);
  transition:
    transform 0.2s cubic-bezier(0.32, 0.72, 0, 1),
    box-shadow 0.2s ease;
}

.liquid-glass-card {
  background-color: var(--glass-surface);
  background-image: var(--glass-sheen);
  backdrop-filter: blur(28px) saturate(195%);
  -webkit-backdrop-filter: blur(28px) saturate(195%);
  border: 1px solid var(--glass-border-outer);
  box-shadow: var(--glass-shadow);
  transition:
    transform 0.18s cubic-bezier(0.32, 0.72, 0, 1),
    background-color 0.2s ease,
    box-shadow 0.2s ease;
}

.liquid-glass-card:hover {
  background-color: var(--glass-surface-hover);
}

.liquid-glass-row {
  transition: background-color 0.15s ease, transform 0.16s cubic-bezier(0.32, 0.72, 0, 1);
}

.liquid-glass-row:hover {
  background-color: var(--glass-subtle);
}

.liquid-glass-pill {
  background-color: var(--glass-surface-strong);
  background-image: var(--glass-sheen);
  backdrop-filter: blur(38px) saturate(215%);
  -webkit-backdrop-filter: blur(38px) saturate(215%);
  border: 1px solid var(--glass-border-outer);
  box-shadow: var(--glass-pill-shadow);
}

.liquid-glass-header {
  background-color: var(--glass-header);
  backdrop-filter: blur(30px) saturate(195%);
  -webkit-backdrop-filter: blur(30px) saturate(195%);
}

.liquid-glass-sheet {
  background-color: var(--glass-sheet);
  background-image: var(--glass-sheen);
  backdrop-filter: blur(44px) saturate(220%);
  -webkit-backdrop-filter: blur(44px) saturate(220%);
  border-top: 1px solid var(--glass-border-outer);
  box-shadow:
    0 -18px 52px rgba(0, 0, 0, 0.24),
    inset 0 1.25px 0.75px var(--glass-border);
}

.liquid-glass-well {
  background-color: var(--glass-well);
  backdrop-filter: blur(20px) saturate(170%);
  -webkit-backdrop-filter: blur(20px) saturate(170%);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.08);
}

.liquid-glass-thumb {
  background-color: var(--glass-thumb);
  background-image: var(--glass-sheen);
  backdrop-filter: blur(22px) saturate(185%);
  -webkit-backdrop-filter: blur(22px) saturate(185%);
  box-shadow: var(--glass-thumb-shadow);
}

/* Specular Glass Wordmark */
.liquid-wordmark {
  background-image: var(--wordmark-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: var(--wordmark-shadow);
}

/* Animations */
@keyframes emeraldPulse {
  0%,
  100% {
    transform: scale(1);
    opacity: 0.95;
  }
  50% {
    transform: scale(1.85);
    opacity: 0.18;
  }
}

@keyframes sheetSlideUp {
  from {
    transform: translateY(100%);
    opacity: 0.5;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes toastRise {
  from {
    opacity: 0;
    transform: translate(-50%, 10px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0) scale(1);
  }
}

@keyframes rowSpringIn {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes starPop {
  0% {
    transform: scale(1);
  }
  40% {
    transform: scale(1.3);
  }
  75% {
    transform: scale(0.92);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes shimmerSweep {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

.animate-emerald-ping {
  animation: emeraldPulse 2.2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}

.animate-sheet-up {
  animation: sheetSlideUp 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.animate-fade-in {
  animation: fadeIn 0.2s ease-out forwards;
}

.animate-toast {
  animation: toastRise 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.animate-row-in {
  animation: rowSpringIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.animate-star-pop {
  animation: starPop 0.34s cubic-bezier(0.22, 1, 0.36, 1);
}

.animate-shimmer {
  position: relative;
  overflow: hidden;
}

.animate-shimmer::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 255, 255, 0.16) 50%,
    transparent 100%
  );
  animation: shimmerSweep 1.3s ease-in-out infinite;
}

/* iPhone Duo / Foldable Dual-Screen & Wide Split-View Support */
.duo-shell {
  display: block;
}

.duo-detail-pane {
  display: none;
}

@media (min-width: 768px) {
  .duo-shell {
    display: grid;
    grid-template-columns: minmax(360px, 430px) 1fr;
    min-height: 100dvh;
    max-width: 1180px;
    margin-inline: auto;
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }

  .duo-list-pane {
    position: relative;
    border-right: 1px solid var(--border-hairline);
    min-height: 100dvh;
  }

  .duo-detail-pane {
    display: flex;
    flex-direction: column;
    position: sticky;
    top: 0;
    height: 100dvh;
    overflow: hidden;
  }
}

/* Hardware dual-screen / foldable hinge awareness (CSS Viewport Segments) */
@media (horizontal-viewport-segments: 2) {
  .duo-shell {
    display: grid;
    grid-template-columns:
      env(viewport-segment-width 0 0)
      calc(env(viewport-segment-left 1 0) - env(viewport-segment-right 0 0))
      env(viewport-segment-width 1 0);
    max-width: none;
    margin-inline: 0;
  }

  .duo-list-pane {
    grid-column: 1;
    border-right: none;
  }

  .duo-detail-pane {
    grid-column: 3;
    display: flex;
    flex-direction: column;
    position: sticky;
    top: 0;
    height: 100dvh;
    overflow: hidden;
  }
}

```

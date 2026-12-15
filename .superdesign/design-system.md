# The Queue — Design System

## Brand Identity
- **Product:** `theQueue.` — ultra-minimalist, Apple Liquid Glass client feedback & project queue PWA for small-business app consulting.
- **Co-Branded Client Example:** `Gina Fuchs Elite` (`GF Elite`, Baseball & Softball Training App).
- **Logos:** Always render the exact uploaded Brand Asset logos (`theQueue.` Active Stack 3-pill squircle + `GF Elite` black/lime squircle). Never substitute initials, emoji, generic marks, or text-only placeholders.

## Visual Aesthetic — Apple Liquid Glass (iOS 26)
- **Light Mode:**
  - Canvas: Cool platinum `#E6EBF2` with soft atmospheric radial washes (slate-blue, steel, whisper emerald `#10B981`).
  - Glass Surfaces: `rgba(255, 255, 255, 0.72)` with `backdrop-filter: blur(28px) saturate(195%)`, crisp white top specular rim (`inset 0 1.5px 0 rgba(255,255,255,0.98)`), subtle outer border `rgba(15, 23, 42, 0.11)`, layered contact + ambient shadow.
  - Ink: Primary `#0F1115`, Secondary `#475569`, Tertiary `#5B6B80`.
- **OLED Dark Mode:**
  - Canvas: Pure `#000000` with subtle cool-graphite & emerald specular depth pools.
  - Glass Surfaces: `rgba(24, 24, 28, 0.68)` with `inset 0 1px 0 rgba(255,255,255,0.2)` top rim and `rgba(255,255,255,0.11)` outer hairline.
  - Ink: Primary `#FFFFFF`, Secondary `#9AA6B8`, Tertiary `#64748B`.
- **Semantic Accents:**
  - Emerald `#10B981`: Live `Building Now` status dot, active hero tint, `theQueue.` brand period.
  - Sky `#0EA5E9`: Swipe Reply action & info badges.
  - Rose `#F43F5E`: Delete action & bug category.

## Typography
- **UI Body & Headings:** `Inter`, `-apple-system`, `BlinkMacSystemFont`, sans-serif.
- **Brand Lockup (`theQueue.`):** `Plus Jakarta Sans` — `the` (500, muted) + `Queue` (800, tight `-0.045em`) + emerald dot.
- **Client Title (`Gina Fuchs Elite`):** `Allo` — `font-weight: 800`, `font-style: italic`, `letter-spacing: -0.03em`.

## Radii & Spacing
- 4px spacing grid, generous mobile padding (`20px` horizontal).
- Grouped Liquid Glass containers: `22px` radius with `1px` inset hairline dividers.
- Hero focus card: `24px` radius.
- Segmented toggle & floating bottom input bar: full pill (`9999px` / `28px`).
- Bottom sheets: `32px` top radius.

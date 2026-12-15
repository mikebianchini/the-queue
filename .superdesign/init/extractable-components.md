# Extractable Components

#### Layout Components

## ClientHeader
- Source: `src/components/client/ClientHeader.tsx`
- Category: layout
- Description: Sticky translucent Liquid Glass co-branded header with `theQueue.` lockup, client logo/name, and sliding Queue/Done segmented pill toggle.
- Extractable props: `workspaceName` (string), `activeTab` ("queue" | "done", default: "queue")
- Hardcoded: BrandMark SVG, Liquid Glass CSS classes, Queue/Done icons and labels.

## InputBar
- Source: `src/components/client/InputBar.tsx`
- Category: layout
- Description: Floating frosted Liquid Glass iMessage-style bottom intake bar with camera upload and send button.
- Extractable props: `isSubmitting` (boolean, default: false)
- Hardcoded: Placeholder text, camera/send icons, frosted pill styling.

#### Basic Components

## BrandLockup
- Source: `src/components/BrandLockup.tsx`
- Category: basic
- Description: Active Stack squircle icon + dual-weight Plus Jakarta Sans `theQueue.` wordmark with emerald accent dot.
- Extractable props: `size` ("md" | "lg", default: "lg")
- Hardcoded: SVG geometry, wordmark typography, emerald accent dot.

## QueueCard
- Source: `src/components/client/QueueCard.tsx`
- Category: basic
- Description: Task item row (elevated emerald hero card for Building Now, or grouped Liquid Glass row with icon tile, preview, timestamp, and swipe Reply/Delete for Up Next).
- Extractable props: `mode` ("building" | "queued")
- Hardcoded: Swipe action tray styling, chevron/grip icons, glass shadow tokens.

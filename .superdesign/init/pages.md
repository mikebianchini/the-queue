# Page Dependency Trees

## / (Client Mobile & iPhone Duo View)
Entry: `src/components/client/ClientView.tsx`
Dependencies:
- `src/lib/api.ts`
  - `src/lib/seed.ts`
  - `src/types/queue.ts`
- `src/lib/useTheme.ts`
- `src/components/client/ClientHeader.tsx`
  - `src/components/BrandLockup.tsx`
    - `src/components/BrandMark.tsx`
- `src/components/client/QueueSection.tsx`
  - `src/components/client/QueueCard.tsx`
    - `src/lib/itemIcon.tsx`
- `src/components/client/DoneList.tsx`
- `src/components/client/InputBar.tsx`
- `src/components/client/ItemDetailSheet.tsx`
  - `src/lib/itemIcon.tsx`
- `src/components/client/Toast.tsx`

## /admin (Builder Admin Console)
Entry: `src/components/admin/AdminView.tsx`
Dependencies:
- `src/lib/api.ts`
  - `src/types/queue.ts`
- `src/components/BrandLockup.tsx`
  - `src/components/BrandMark.tsx`
- `src/components/admin/AdminAuthGate.tsx`
- `src/components/admin/AdminItemRow.tsx`
  - `src/lib/itemIcon.tsx`
  - `src/lib/promptBuilder.ts`
- `src/components/admin/ClientManagerModal.tsx`

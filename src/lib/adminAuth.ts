const UNLOCK_KEY = 'the-queue:builder-unlocked:v1';
const EXPECTED_PIN = (import.meta.env.VITE_ADMIN_PIN as string | undefined)?.trim() || '9791';

export function isBuilderUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function markBuilderUnlocked(): void {
  try {
    window.localStorage.setItem(UNLOCK_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function verifyBuilderPin(pin: string): boolean {
  if (pin.trim() === EXPECTED_PIN) {
    markBuilderUnlocked();
    return true;
  }
  return false;
}

export function lockBuilderSession(): void {
  try {
    window.localStorage.removeItem(UNLOCK_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function navigateSpa(path: string): void {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

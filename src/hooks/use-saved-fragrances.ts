import { useSyncExternalStore } from 'react';

const storageKey = 'fragrance-dupes:saved';

function read() {
  try {
    return localStorage.getItem(storageKey) ?? '[]';
  } catch {
    return '[]';
  }
}

function subscribe(listener: () => void) {
  window.addEventListener(storageKey, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(storageKey, listener);
    window.removeEventListener('storage', listener);
  };
}

function getSaved(snapshot: string): string[] {
  try {
    const value: unknown = JSON.parse(snapshot);
    return Array.isArray(value)
      ? value.filter((item) => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function useSavedFragrances() {
  const snapshot = useSyncExternalStore(subscribe, read, () => null);
  const saved = getSaved(snapshot ?? '[]');

  function toggle(slug: string) {
    const current = getSaved(read());
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify(
          current.includes(slug)
            ? current.filter((item) => item !== slug)
            : [...current, slug]
        )
      );
      window.dispatchEvent(new Event(storageKey));
    } catch {
      // The catalog is still available when browser storage is disabled.
    }
  }

  return { saved, toggle, ready: snapshot !== null };
}

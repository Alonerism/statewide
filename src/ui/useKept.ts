import { useEffect, useState } from 'react';

function read<T>(key: string, empty: T): T {
  if (!key) return empty;
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : empty;
  } catch {
    return empty;
  }
}

export function forget(...keys: string[]) {
  try {
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Nothing was stored.
  }
}

/** State that survives a reload, for things people are in the middle of typing. Without a key it is not kept. `kept` is false when there was no room. */
export function useKept<T>(key: string, empty: T): [T, (v: T) => void, boolean] {
  const [value, setValue] = useState<T>(() => read(key, empty));
  const [kept, setKept] = useState(true);
  useEffect(() => {
    if (!key) return;
    try {
      const text = JSON.stringify(value);
      if (text === JSON.stringify(empty)) localStorage.removeItem(key);
      else localStorage.setItem(key, text);
      setKept(true);
    } catch {
      setKept(false);
    }
    // The empty value never changes for a given key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, value]);
  return [value, setValue, kept];
}

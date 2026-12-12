import { useEffect, useState } from "react";

/** useState persisted to localStorage (for lightweight UI preferences only). */
export function useLocalState<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`vs.${key}`);
      return raw == null ? initial : { ...(typeof initial === "object" && !Array.isArray(initial) ? initial : {}), ...JSON.parse(raw) } as T;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(`vs.${key}`, JSON.stringify(value));
    } catch {
      /* storage full or unavailable: preference simply isn't persisted */
    }
  }, [key, value]);
  return [value, setValue];
}

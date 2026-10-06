"use client";

import { useCallback, useSyncExternalStore } from "react";

const EVENT = "xone-stored-choice";

/** A small remembered choice (like Table vs Tiles), kept in the browser and shared across tabs. */
export function useStoredChoice<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (value: T) => void] {
   const subscribe = useCallback((onChange: () => void) => {
      window.addEventListener("storage", onChange);
      window.addEventListener(EVENT, onChange);
      return () => {
         window.removeEventListener("storage", onChange);
         window.removeEventListener(EVENT, onChange);
      };
   }, []);
   const read = useCallback((): T => {
      try {
         const stored = localStorage.getItem(key) as T | null;
         return stored && allowed.includes(stored) ? stored : fallback;
      } catch {
         return fallback;
      }
   }, [key, fallback, allowed]);
   const value = useSyncExternalStore(subscribe, read, () => fallback);
   const set = useCallback(
      (next: T) => {
         try {
            localStorage.setItem(key, next);
         } catch {}
         window.dispatchEvent(new Event(EVENT));
      },
      [key],
   );
   return [value, set];
}

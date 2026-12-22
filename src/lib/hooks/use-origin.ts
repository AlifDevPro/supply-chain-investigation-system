"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** The browser origin, or "" during server rendering. */
export function useOrigin(): string {
  return useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => "",
  );
}

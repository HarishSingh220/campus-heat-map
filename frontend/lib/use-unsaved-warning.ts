"use client";

import { useEffect } from "react";

/**
 * Ask the browser to confirm before a reload or tab close would throw away
 * unsaved form edits. Client-side route changes cannot be blocked the same
 * way in the App Router, so this covers the destructive case (leaving the
 * page entirely).
 */
export function useUnsavedChangesWarning(hasUnsavedChanges: boolean): void {
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older Chromium builds still look at returnValue.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);
}

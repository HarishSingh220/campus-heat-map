"use client";

import { useState } from "react";

import { downloadIcs, toApiError } from "@/lib/api";
import { buttonClass } from "@/lib/styles";

/** Fetches the authenticated .ics file and hands it to the browser. */
export function CalendarDownload({ topicId }: { topicId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleDownload = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const filename = await downloadIcs(topicId);
      setNotice(`Calendar file downloaded${filename ? ` as ${filename}` : ""}.`);
    } catch (caught) {
      setError(toApiError(caught).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={handleDownload}
        disabled={busy}
        className={buttonClass("outline", { size: "sm" })}
      >
        <span aria-hidden="true" className="mr-1.5">
          ▾
        </span>
        {busy ? "Preparing calendar file…" : "Add to calendar (.ics)"}
      </button>
      <p role="status" aria-live="polite" className="mt-1 text-xs text-faded">
        {notice ?? ""}
      </p>
      {error ? (
        <p
          role="alert"
          className="mt-1 border-l-4 border-stamp pl-2 text-sm font-bold leading-snug text-stamp"
        >
          Couldn’t download the calendar file: {error}
        </p>
      ) : null}
    </div>
  );
}

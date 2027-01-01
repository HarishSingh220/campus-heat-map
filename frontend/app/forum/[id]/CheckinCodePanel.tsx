"use client";

import { useEffect, useState } from "react";

import { InlineAlert } from "@/components/Feedback";
import {
  getCheckinCode,
  isAbortError,
  rotateCheckinCode,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { FIELD_HINT, buttonClass } from "@/lib/styles";

interface CheckinCodePanelProps {
  topicId: string;
  onUnauthorized: () => void;
}

type CodeState =
  | { status: "loading" }
  | { status: "error"; error: ApiError }
  | { status: "ready"; code: string | null };

function formatCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

/** Organizer-only check-in code display and rotation control. */
export function CheckinCodePanel({
  topicId,
  onUnauthorized,
}: CheckinCodePanelProps) {
  const [state, setState] = useState<CodeState>({ status: "loading" });
  const [version, setVersion] = useState(0);
  const [rotating, setRotating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getCheckinCode(topicId).then(
      (code) => {
        if (!active) return;
        setState({ status: "ready", code });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          onUnauthorized();
        }
        setState({ status: "error", error: apiError });
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [topicId, version, onUnauthorized]);

  const handleRotate = async () => {
    if (rotating) return;
    setRotating(true);
    setActionError(null);
    setNotice(null);
    try {
      const code = await rotateCheckinCode(topicId);
      setState({ status: "ready", code });
      setNotice(
        code === null
          ? "A fresh code will be available shortly."
          : "New check-in code generated. The old code no longer works.",
      );
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        setActionError("Your session has expired. Sign in again to manage check-in.");
      } else {
        setActionError(apiError.message);
      }
    } finally {
      setRotating(false);
    }
  };

  const code = state.status === "ready" ? state.code : null;

  return (
    <div className="mt-5 border-t border-ink/40 pt-4">
      <h3 className="font-headline text-lg font-extrabold leading-tight">
        Check-in code
      </h3>
      <p className={`${FIELD_HINT} mt-1`}>
        Share this 6-digit code with attendees so they can check in from their
        phone. Rotating replaces the old code immediately.
      </p>

      {state.status === "loading" ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-3 text-sm italic text-faded"
        >
          Fetching the current code…
        </p>
      ) : state.status === "error" ? (
        <div className="mt-3 space-y-2">
          <InlineAlert>{state.error.message}</InlineAlert>
          <button
            type="button"
            onClick={() => {
              setState({ status: "loading" });
              setVersion((value) => value + 1);
            }}
            className={buttonClass("outline", { size: "sm" })}
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="mt-3 border-2 border-ink bg-newsprint-dim px-4 py-3">
          {code ? (
            <p className="font-headline text-3xl font-black tracking-[0.18em] tabular-nums">
              {formatCode(code)}
            </p>
          ) : (
            <p className="text-sm italic text-faded">
              No code generated yet. Generate one when you’re ready to take
              attendance.
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={handleRotate}
        disabled={rotating || state.status === "loading"}
        className={`${buttonClass("outline", { size: "sm" })} mt-3`}
      >
        {rotating
          ? "Generating…"
          : code
            ? "Rotate code"
            : "Generate code"}
      </button>
      <p role="status" aria-live="polite" className="mt-1 text-sm font-bold text-ink">
        {notice ?? ""}
      </p>
      {actionError ? <InlineAlert className="mt-2">{actionError}</InlineAlert> : null}
    </div>
  );
}

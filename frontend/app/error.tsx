"use client";

import { ErrorPanel } from "@/components/Feedback";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="page-pad">
      <div className="mx-auto max-w-2xl">
        <ErrorPanel
          title="The presses jammed."
          message="Something went wrong while setting this page. Try again, or head back to the front page."
          code={error.digest}
          onRetry={reset}
          retryLabel="Try again"
        />
      </div>
    </div>
  );
}

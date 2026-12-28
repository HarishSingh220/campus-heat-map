import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { SignUpView } from "./SignUpView";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Join The Campus Chronicle to react, comment and post campus events.",
};

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className="page-pad">
          <div className="mx-auto max-w-2xl">
            <LoadingPanel label="Preparing your press pass…" />
          </div>
        </div>
      }
    >
      <SignUpView />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
import { SignUpView } from "./SignUpView";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Join The Campus Chronicle to react, comment and post campus events.",
};

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className={PAGE_PAD}>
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

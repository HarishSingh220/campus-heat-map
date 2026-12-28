import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
import { SignInView } from "./SignInView";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to The Campus Chronicle to react, comment and post events.",
};

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className={PAGE_PAD}>
          <div className="mx-auto max-w-2xl">
            <LoadingPanel label="Checking your press pass…" />
          </div>
        </div>
      }
    >
      <SignInView />
    </Suspense>
  );
}

import type { Metadata } from "next";

import { OAuthCallbackView } from "./OAuthCallbackView";

export const metadata: Metadata = {
  title: "Signing in",
  description: "Finishing sign-in to The Campus Chronicle.",
};

export default function OAuthCallbackPage() {
  return <OAuthCallbackView />;
}

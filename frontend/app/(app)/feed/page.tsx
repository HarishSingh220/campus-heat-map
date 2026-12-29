import type { Metadata } from "next";

import { FeedView } from "./FeedView";

export const metadata: Metadata = {
  title: "Feed",
  description: "Ongoing and upcoming campus events.",
};

export default function FeedPage() {
  return <FeedView />;
}

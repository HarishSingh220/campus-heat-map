import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingPanel } from "@/components/Feedback";
import { PAGE_PAD } from "@/lib/styles";
import { SocietyView } from "./SocietyView";

export const metadata: Metadata = {
  title: "Society",
  description:
    "A campus society’s page on The Campus Chronicle: profile, socials, followers and events.",
};

export default async function SocietyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <Suspense
      fallback={
        <div className={PAGE_PAD}>
          <LoadingPanel label="Opening the society page…" lines={4} />
        </div>
      }
    >
      <SocietyView slug={slug} />
    </Suspense>
  );
}

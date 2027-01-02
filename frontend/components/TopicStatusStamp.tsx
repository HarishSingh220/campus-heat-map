import { Stamp } from "@/components/Stamp";
import type { TopicStatus } from "@/lib/types";

interface TopicStatusStampProps {
  status: TopicStatus | null | undefined;
  size?: "sm" | "md";
  tilt?: "left" | "right" | "none";
}

/** Rubber-stamp badge for non-published notice states. */
export function TopicStatusStamp({
  status,
  size = "sm",
  tilt = "none",
}: TopicStatusStampProps) {
  if (!status || status === "published") return null;
  if (status === "cancelled") {
    return (
      <Stamp tone="red" size={size} tilt={tilt}>
        Cancelled
      </Stamp>
    );
  }
  if (status === "completed") {
    return (
      <Stamp tone="ink" size={size} tilt={tilt}>
        Completed
      </Stamp>
    );
  }
  if (status === "rescheduled") {
    return (
      <Stamp tone="red" size={size} tilt={tilt}>
        Rescheduled
      </Stamp>
    );
  }
  if (status === "draft") {
    return (
      <Stamp tone="faded" size={size} tilt={tilt}>
        Draft
      </Stamp>
    );
  }
  return null;
}

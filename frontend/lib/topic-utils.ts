import type { ReactionSummary, Topic } from "@/lib/types";

/** Merge a fresh reaction summary from the API back into a topic. */
export function applyReactions(
  topic: Topic,
  reactions: ReactionSummary[],
): Topic {
  return {
    ...topic,
    reactions,
    reaction_count: reactions.reduce((sum, item) => sum + item.count, 0),
    my_reactions: reactions
      .filter((item) => item.reacted_by_me)
      .map((item) => item.emoji),
  };
}

/** True once an event is cancelled, completed or its end time has passed. */
export function isEventClosed(topic: Topic): boolean {
  if (topic.status === "cancelled" || topic.status === "completed") {
    return true;
  }
  const end = new Date(topic.ends_at).getTime();
  return Number.isFinite(end) && end <= Date.now();
}

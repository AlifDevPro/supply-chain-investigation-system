import type { Metadata } from "next";
import { ExploreFrame } from "@/components/common/explore-frame";
import { ReviewQueue } from "@/components/review/review-queue";
import { getOperatorAvailability } from "@/lib/data";
import { getReviewQueueData } from "@/lib/data/pages";
import { settle } from "@/lib/data/settle";
import { requireMember } from "@/lib/runtime";

export const metadata: Metadata = { title: "Review Queue" };

const DESCRIPTION =
  "Questions the platform needs your team to answer, held signals without a case, and cases waiting for a human decision. Decisions and answers are recorded against the signed-in member.";

export default async function ReviewPage() {
  const result = await settle(getReviewQueueData());
  if (!result.ok) {
    return <ExploreFrame title="Review Queue" description={DESCRIPTION} error={result.error} what="the review queue" />;
  }
  const role = (await requireMember()).role;
  const { items, requests, persisted } = result.data;
  return (
    <ExploreFrame
      title="Review Queue"
      description={DESCRIPTION}
      freshness={result.data.freshness}
      what="the review queue"
      isEmpty={items.length === 0 && requests.length === 0}
      emptyTitle="Nothing waiting for review"
      emptyBody="No open question for the team, no held signal without a case, and no case in needs_review or awaiting_approval."
    >
      <ReviewQueue items={items} requests={requests} operator={getOperatorAvailability()} role={role} persisted={persisted} />
    </ExploreFrame>
  );
}

import type { Metadata } from "next";
import { AiQuestionsPanel } from "@/components/audit/ai-questions-panel";
import { AuditView } from "@/components/audit/audit-view";
import { ExploreFrame } from "@/components/common/explore-frame";
import { getAiQueryAudit } from "@/lib/data/assistant";
import { getAuditPageData } from "@/lib/data/pages";
import { settle } from "@/lib/data/settle";

export const metadata: Metadata = { title: "Audit & Security" };

const DESCRIPTION = "Append-only events as an audit trail, plus security facts read from the database when one is configured.";

export default async function AuditPage() {
  const [result, aiQuestions] = await Promise.all([settle(getAuditPageData()), settle(getAiQueryAudit())]);
  if (!result.ok) {
    return <ExploreFrame title="Audit & Security" description={DESCRIPTION} error={result.error} what="the audit trail" />;
  }
  return (
    <ExploreFrame
      title="Audit & Security"
      description={DESCRIPTION}
      freshness={result.data.freshness}
      what="the audit trail"
    >
      <div className="space-y-5">
        <AuditView rows={result.data.rows} inspection={result.data.inspection} storeMode={result.data.storeMode} />
        {aiQuestions.ok ? (
          aiQuestions.data ? <AiQuestionsPanel rows={aiQuestions.data} /> : null
        ) : (
          <p role="alert" className="text-dense text-status-conflicted">
            AI questions could not be read. Nothing was substituted.
          </p>
        )}
      </div>
    </ExploreFrame>
  );
}

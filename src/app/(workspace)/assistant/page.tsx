import type { Metadata } from "next";
import { AssistantWorkspace } from "@/components/assistant/assistant-workspace";
import { ExploreFrame } from "@/components/common/explore-frame";
import { MAX_QUESTION_CHARS } from "@/lib/assistant/types";
import { getAssistantPageData } from "@/lib/data/assistant";
import { settle } from "@/lib/data/settle";

export const metadata: Metadata = { title: "Ask AI" };

const DESCRIPTION =
  "Ask questions about your organization's investigations, signals and records. The assistant can only read, through a fixed set of lookups scoped to your organization. Answers are AI-written; charts and tables show the looked-up records.";

function questionParam(value: string | string[] | undefined): string | null {
  const raw = (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  return raw.length >= 3 ? raw.slice(0, MAX_QUESTION_CHARS) : null;
}

export default async function AssistantPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const initialQuestion = questionParam((await searchParams).q);
  const result = await settle(getAssistantPageData());
  if (!result.ok) {
    return <ExploreFrame title="Ask AI" description={DESCRIPTION} error={result.error} what="the assistant" />;
  }
  const { status, canManage, history } = result.data;
  return (
    <ExploreFrame title="Ask AI" description={DESCRIPTION} what="the assistant">
      <AssistantWorkspace status={status} canManage={canManage} history={history} initialQuestion={initialQuestion} />
    </ExploreFrame>
  );
}

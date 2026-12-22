import type { Metadata } from "next";
import { ExploreFrame } from "@/components/common/explore-frame";
import { SETTINGS_TABS, SettingsView, type SettingsTab } from "@/components/settings/settings-view";
import { getSettingsData } from "@/lib/data/pages";
import { settle } from "@/lib/data/settle";

export const metadata: Metadata = { title: "Settings" };

const DESCRIPTION = "Your organization, team, API keys and server configuration. Secret values appear only as set or not set.";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const requested = (await searchParams).tab;
  const tab = SETTINGS_TABS.find((t) => t === requested) as SettingsTab | undefined;
  const result = await settle(getSettingsData());
  if (!result.ok) {
    return <ExploreFrame title="Settings" description={DESCRIPTION} error={result.error} what="settings" />;
  }
  return (
    <ExploreFrame title="Settings" description={DESCRIPTION} freshness={result.data.freshness} what="settings">
      <SettingsView data={result.data} tab={tab} />
    </ExploreFrame>
  );
}

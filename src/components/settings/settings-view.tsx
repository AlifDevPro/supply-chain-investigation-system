import { Building2, CheckCircle2, CircleDashed, Cpu, KeyRound, ListChecks, Server, Users } from "lucide-react";
import { InfoHint } from "@/components/common/info-hint";
import { Panel } from "@/components/common/panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SettingsData } from "@/lib/data/pages";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AiSettingsPanel } from "./ai-settings-panel";
import { ApiKeysPanel } from "./api-keys-panel";
import { TeamPanel } from "./team-panel";

export const SETTINGS_TABS = ["organization", "team", "api-keys", "system"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-muted/60 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function ConfigTile({ label, ok, value, hint }: { label: string; ok: boolean; value: string; hint?: string }) {
  const Icon = ok ? CheckCircle2 : CircleDashed;
  return (
    <li className="flex items-center gap-3 rounded-xl bg-muted/60 p-3">
      <Icon aria-hidden="true" className={cn("size-5 shrink-0", ok ? "text-status-verified" : "text-text-tertiary")} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-dense font-medium">
          {label}
          {hint ? <InfoHint label={label}>{hint}</InfoHint> : null}
        </p>
        <p className="truncate font-mono text-xs text-muted-foreground">{value}</p>
      </div>
    </li>
  );
}

function OrganizationTab({ data }: { data: SettingsData }) {
  const activeMembers = data.members.filter((m) => !m.disabled).length;
  const activeKeys = data.apiKeys.filter((k) => !k.revokedAt).length;
  return (
    <Panel title={data.organization.name} icon={Building2}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Members" value={activeMembers} />
        <Stat label="Open invites" value={data.invitations.length} />
        <Stat label="Active API keys" value={activeKeys} />
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-dense sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt className="text-muted-foreground">Workspace ID</dt>
        <dd className="font-mono text-xs break-all">{data.organization.id}</dd>
        {data.organization.slug ? (
          <>
            <dt className="text-muted-foreground">Slug</dt>
            <dd className="font-mono text-xs">{data.organization.slug}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Created</dt>
        <dd>
          <time dateTime={data.organization.createdAt}>{formatDateTime(data.organization.createdAt)}</time>
        </dd>
      </dl>
    </Panel>
  );
}

function SystemTab({ data }: { data: SettingsData }) {
  const set = (v: "set" | "not set") => v === "set";
  return (
    <div className="space-y-5">
      <Panel
        title="Server"
        icon={Server}
        actions={<InfoHint label="Server configuration">Set in the server environment. Secrets show only as set or not set.</InfoHint>}
      >
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label="Server configuration">
          <ConfigTile label="Data store" ok={data.dataSource === "database"} value={data.dataSource} />
          <ConfigTile label="Session secret" ok={set(data.sessionSecret)} value={data.sessionSecret} />
          <ConfigTile label="Token vault key" ok={set(data.encryptionKey)} value={data.encryptionKey} hint="INTEGRATIONS_ENCRYPTION_KEY. Required to connect Gmail or Zoho." />
          <ConfigTile label="Google sign-in" ok={set(data.googleSignIn)} value={data.googleSignIn} />
          <ConfigTile label="Zoho platform app" ok={set(data.zohoOAuth)} value={data.zohoOAuth} hint="Organizations can also use their own Zoho app from Integrations." />
          <ConfigTile
            label="Operator actions"
            ok={data.enableOperatorActions}
            value={data.enableOperatorActions ? "enabled" : "disabled"}
            hint="ENABLE_OPERATOR_ACTIONS. Off means the pipeline can only be driven by real connectors and the ingest API."
          />
          <ConfigTile label="MCP tool timeout" ok value={`${data.mcpTimeoutMs} ms`} />
        </ul>
      </Panel>
      <Panel title="AI extraction" icon={Cpu} actions={<InfoHint label="AI extraction">The server selects one provider. Remote processing requires organization opt-in. There is no provider fallback.</InfoHint>}>
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label="AI extraction">
          <ConfigTile label="Provider" ok={data.aiProvider !== "none"} value={data.aiProvider} />
          <ConfigTile label="Model" ok={set(data.ollamaModel)} value={data.ollamaModel} />
          <ConfigTile label="Endpoint" ok value={data.ollamaBaseUrl} />
          <ConfigTile label="Timeout" ok value={`${data.aiTimeoutMs} ms per attempt`} />
          <ConfigTile label="Retries" ok value={String(data.aiMaxRetries)} />
        </ul>
      </Panel>
      <Panel title="Rule versions" icon={ListChecks}>
        <ul className="flex flex-wrap gap-1.5" aria-label="Rule versions">
          {Object.entries(data.ruleVersions).map(([k, v]) => (
            <li key={k} className="rounded-full border bg-background/60 px-2.5 py-1 font-mono text-xs">
              <span className="text-muted-foreground">{k}</span> {v}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

const TAB_META: Record<SettingsTab, { label: string; Icon: typeof Users }> = {
  organization: { label: "Organization", Icon: Building2 },
  team: { label: "Team", Icon: Users },
  "api-keys": { label: "API keys", Icon: KeyRound },
  system: { label: "System", Icon: Server },
};

export function SettingsView({ data, tab = "organization" }: { data: SettingsData; tab?: SettingsTab }) {
  return (
    <Tabs defaultValue={tab} className="gap-4">
      <TabsList className="h-10 w-full justify-start overflow-x-auto sm:w-fit">
        {SETTINGS_TABS.map((t) => {
          const { label, Icon } = TAB_META[t];
          return (
            <TabsTrigger key={t} value={t} className="px-3">
              <Icon aria-hidden="true" />
              {label}
            </TabsTrigger>
          );
        })}
      </TabsList>
      <TabsContent value="organization" className="space-y-5">
        <OrganizationTab data={data} />
        {data.canManage && <a className="text-sm underline" href="/docs/admin">Documentation studio ↗</a>}
        <AiSettingsPanel status={data.ai} canManage={data.canManage} />
      </TabsContent>
      <TabsContent value="team">
        <TeamPanel members={data.members} invitations={data.invitations} viewerId={data.viewerId} canManage={data.canManage} />
      </TabsContent>
      <TabsContent value="api-keys">
        <ApiKeysPanel keys={data.apiKeys} canManage={data.canManage} />
      </TabsContent>
      <TabsContent value="system">
        <SystemTab data={data} />
      </TabsContent>
    </Tabs>
  );
}

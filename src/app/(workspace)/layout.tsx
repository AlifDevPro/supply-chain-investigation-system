import { redirect } from "next/navigation";
import { AppShell, type ShellIdentity } from "@/components/shell/app-shell";
import { ROLE_LABEL } from "@/lib/auth/roles";
import { readSession, type SessionUser } from "@/lib/auth/session";
import { notificationSummary } from "@/lib/data/information";
import type { NotificationSummary } from "@/lib/information/view";
import { logEvent } from "@/lib/log";
import { currentMember, getAccountStores, getTenantRuntime } from "@/lib/runtime";

async function organizationName(tenantId: string): Promise<string> {
  try {
    const org = await getAccountStores().then(({ orgs }) => orgs.getOrganization(tenantId));
    return org?.name ?? "Your organization";
  } catch (error) {
    logEvent("warn", "shell.organization_unavailable", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return "Your organization";
  }
}

async function notifications(tenantId: string): Promise<NotificationSummary | null> {
  try {
    return await notificationSummary(await getTenantRuntime(tenantId));
  } catch (error) {
    logEvent("warn", "shell.requests_unavailable", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return null;
  }
}

/**
 * The shell's identity. A removed member is sent to sign-in. When the store cannot be reached, the shell still
 * renders from the cookie: every page re-checks membership before reading data, so nothing is shown.
 */
async function shellUser(): Promise<SessionUser> {
  const session = await readSession();
  if (!session) redirect("/login");
  let member: SessionUser | null;
  try {
    member = await currentMember();
  } catch (error) {
    logEvent("warn", "shell.member_unavailable", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return session;
  }
  if (!member) redirect("/login?error=removed");
  return member;
}

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await shellUser();
  const [orgName, summary] = await Promise.all([organizationName(user.tenantId), notifications(user.tenantId)]);
  const identity: ShellIdentity = {
    displayName: user.displayName,
    email: user.email,
    roleLabel: ROLE_LABEL[user.role],
    organizationName: orgName,
  };
  return (
    <AppShell identity={identity} notifications={summary}>
      {children}
    </AppShell>
  );
}

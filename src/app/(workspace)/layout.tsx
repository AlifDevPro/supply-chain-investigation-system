import { redirect } from "next/navigation";
import { AppShell, type ShellIdentity } from "@/components/shell/app-shell";
import { ROLE_LABEL } from "@/lib/auth/roles";
import { readSession, type SessionUser } from "@/lib/auth/session";
import { logEvent } from "@/lib/log";
import { currentMember, getAccountStores } from "@/lib/runtime";

async function organizationName(tenantId: string): Promise<string> {
  try {
    const org = await getAccountStores().then(({ orgs }) => orgs.getOrganization(tenantId));
    return org?.name ?? "Your organization";
  } catch (error) {
    logEvent("warn", "shell.organization_unavailable", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return "Your organization";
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
  const identity: ShellIdentity = {
    displayName: user.displayName,
    email: user.email,
    roleLabel: ROLE_LABEL[user.role],
    organizationName: await organizationName(user.tenantId),
  };
  return <AppShell identity={identity}>{children}</AppShell>;
}

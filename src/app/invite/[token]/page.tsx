import type { Metadata } from "next";
import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
import { GoogleSignIn } from "@/components/auth/google-sign-in";
import { Button } from "@/components/ui/button";
import { googleConfigured } from "@/lib/auth/google-oauth";
import { lookupInvite, MemberAdminError } from "@/lib/auth/members";
import { ROLE_LABEL } from "@/lib/auth/roles";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/log";
import { currentMember, getRuntime } from "@/lib/runtime";
import { AcceptInviteForm } from "./accept-form";

export const metadata: Metadata = { title: "Join organization", robots: { index: false } };

const CALLBACK_ERRORS: Record<string, string> = {
  email_mismatch: "That Google account does not match this invite's email.",
  email_taken: "That email already belongs to an account. Sign in instead.",
  invite_used: "This invite was already used.",
  invite_expired: "This invite has expired. Ask for a new link.",
  invite_revoked: "This invite was revoked.",
  invite_invalid: "This invite link is not valid.",
};

function Dead({ message }: { message: string }) {
  return (
    <AuthFrame title="Invite unavailable" description={message}>
      <Button asChild className="w-full">
        <Link href="/login">Go to sign in</Link>
      </Button>
    </AuthFrame>
  );
}

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  let lookup;
  try {
    lookup = await lookupInvite((await getRuntime()).organizations, token);
  } catch (e) {
    if (e instanceof MemberAdminError) return <Dead message={e.message} />;
    logEvent("error", "invite.lookup_failed", { errorClass: e instanceof Error ? e.constructor.name : "unknown" });
    return <Dead message="The invite could not be checked right now. Try again shortly." />;
  }
  const signedIn = await currentMember().catch(() => null);
  if (signedIn) {
    return (
      <Dead
        message={
          signedIn.tenantId === lookup.organization.id
            ? "You are already a member of this organization."
            : "You are signed in to another organization. An account belongs to one organization."
        }
      />
    );
  }

  const { invitation, organization } = lookup;
  const callbackError = typeof error === "string" ? CALLBACK_ERRORS[error] ?? null : null;
  return (
    <AuthFrame title={`Join ${organization.name}`} description={`You're invited as ${ROLE_LABEL[invitation.role]}.`}>
      <div className="space-y-4">
        <GoogleSignIn next="/" invite={token} configured={googleConfigured(getEnv())} label="Join with Google" />
        <p className="text-center text-xs text-muted-foreground">or use email</p>
        <AcceptInviteForm token={token} lockedEmail={invitation.email} />
        {callbackError ? (
          <p role="alert" className="text-sm text-status-conflicted">
            {callbackError}
          </p>
        ) : null}
      </div>
    </AuthFrame>
  );
}

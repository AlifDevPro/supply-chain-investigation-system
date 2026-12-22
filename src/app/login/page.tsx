import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { GoogleSignIn } from "@/components/auth/google-sign-in";
import { googleConfigured } from "@/lib/auth/google-oauth";
import { safeNext } from "@/lib/auth/safe-next";
import { currentMember } from "@/lib/runtime";
import { getEnv } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const GOOGLE_ERRORS: Record<string, string> = {
  google: "Google sign-in could not be completed. Try again, or use email.",
  google_unconfigured: "Google sign-in is not configured on this server.",
  google_limited: "Too many Google sign-in attempts. Wait a minute and try again.",
  removed: "Your access to that organization was removed. Ask a manager for a new invite.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const session = await currentMember().catch(() => null);
  const next = safeNext(params.next);
  if (session) redirect(next);
  const errorKey = typeof params.error === "string" ? params.error : "";
  const googleError = GOOGLE_ERRORS[errorKey] ?? null;
  return (
    <AuthFrame
      title="Welcome back"
      description="Sign in to your organization's investigation workspace."
    >
      <div className="space-y-4">
        <GoogleSignIn next={next} configured={googleConfigured(getEnv())} label="Sign in with Google" />
        <p className="text-center text-xs text-muted-foreground">or use email</p>
        <LoginForm next={next} />
        {googleError ? <p className="text-sm text-status-conflicted">{googleError}</p> : null}
        <p className="text-sm text-muted-foreground">
          No account yet?{" "}
          <Link href={`/signup?next=${encodeURIComponent(next)}`} className="text-primary underline-offset-2 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { GoogleSignIn } from "@/components/auth/google-sign-in";
import { googleConfigured } from "@/lib/auth/google-oauth";
import { safeNext } from "@/lib/auth/safe-next";
import { currentMember } from "@/lib/runtime";
import { getEnv } from "@/lib/env";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await currentMember().catch(() => null);
  const next = safeNext((await searchParams).next);
  if (session) redirect(next);
  return (
    <AuthFrame
      title="Create your workspace"
      description="Sign-up creates a private workspace for your organization. You become its manager and can connect your mailbox and ERP."
    >
      <div className="space-y-4">
        <GoogleSignIn next={next} configured={googleConfigured(getEnv())} label="Sign up with Google" />
        <p className="text-center text-xs text-muted-foreground">or use email</p>
        <SignupForm next={next} />
        <p className="text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href={`/login?next=${encodeURIComponent(next)}`} className="text-primary underline-offset-2 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}

"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { recordAccessEvent } from "@/lib/auth/access-events";
import { acceptInviteWithPassword, MemberAdminError } from "@/lib/auth/members";
import { writeSessionCookie } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/log";
import { getRuntime, getSignupLimiter } from "@/lib/runtime";

export type AcceptInviteState = { status: "idle" } | { status: "error"; message: string };

const inputSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  displayName: z.string().trim().min(1).max(80),
  email: z.email().trim().max(120),
  password: z.string().min(8).max(200),
  confirm: z.string().min(8).max(200),
});

export async function acceptInviteAction(_prev: AcceptInviteState, formData: FormData): Promise<AcceptInviteState> {
  const parsed = inputSchema.safeParse({
    token: formData.get("token"),
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { status: "error", message: "Check your name, email and password (8+ characters)." };
  if (parsed.data.password !== parsed.data.confirm) return { status: "error", message: "The passwords do not match." };
  if (!getEnv().SESSION_SECRET) return { status: "error", message: "Sign-in is not configured." };
  if (!getSignupLimiter().check("invite").allowed) return { status: "error", message: "Too many attempts. Wait a minute." };
  try {
    const runtime = await getRuntime();
    const user = await acceptInviteWithPassword({
      orgs: runtime.organizations,
      token: parsed.data.token,
      email: parsed.data.email,
      displayName: parsed.data.displayName,
      password: parsed.data.password,
    });
    await recordAccessEvent(runtime.repo, user.tenantId, "member.joined", {
      actor: user.displayName.slice(0, 120),
      userId: user.id,
      role: user.role,
      method: "password",
    });
    await writeSessionCookie({ userId: user.id, tenantId: user.tenantId, role: user.role, displayName: user.displayName, email: user.email });
    logEvent("info", "member.joined", { userId: user.id, tenantId: user.tenantId, role: user.role });
    redirect("/");
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    if (error instanceof MemberAdminError) return { status: "error", message: error.message };
    logEvent("error", "member.join_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return { status: "error", message: "The invite could not be accepted. Try again." };
  }
}

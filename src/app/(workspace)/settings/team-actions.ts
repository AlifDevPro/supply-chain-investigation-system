"use server";

import { revalidatePath } from "next/cache";
import { recordAccessEvent } from "@/lib/auth/access-events";
import { changeMemberRole, createInvite, inviteRequestSchema, MemberAdminError, removeMember, revokeInvite, roleChangeSchema } from "@/lib/auth/members";
import { SessionError } from "@/lib/auth/session";
import { logEvent } from "@/lib/log";
import { getConnectorLimiter, getRuntime, requireMember } from "@/lib/runtime";

export type TeamActionState =
  | { status: "idle" }
  | { status: "error"; message: string }
  /** `token` is returned once. The browser turns it into a link; it is stored only as a digest. */
  | { status: "invited"; token: string; role: string; email: string | null; expiresAt: string }
  | { status: "done" };

const INVITE_ID = /^inv-[0-9a-f]{16}$/;

function failure(error: unknown, event: string): TeamActionState {
  if (error instanceof SessionError) return { status: "error", message: "Sign in required." };
  if (error instanceof MemberAdminError) return { status: "error", message: error.message };
  logEvent("error", event, { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
  return { status: "error", message: "Nothing was changed. Try again." };
}

function limited(userId: string): boolean {
  return !getConnectorLimiter().check(`team-${userId}`).allowed;
}

export async function inviteMemberAction(_prev: TeamActionState, formData: FormData): Promise<TeamActionState> {
  try {
    const actor = await requireMember();
    if (limited(actor.userId)) return { status: "error", message: "Too many changes. Wait a minute." };
    const parsed = inviteRequestSchema.safeParse({ role: formData.get("role"), email: formData.get("email") ?? "" });
    if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Invalid invite." };
    const runtime = await getRuntime();
    const { row, token } = await createInvite(runtime.organizations, actor, parsed.data);
    await recordAccessEvent(runtime.repo, actor.tenantId, "member.invited", {
      actor: actor.displayName.slice(0, 120),
      invitationId: row.id,
      role: row.role,
      emailBound: row.email !== null,
    });
    logEvent("info", "member.invited", { invitationId: row.id, tenantId: actor.tenantId, userId: actor.userId });
    revalidatePath("/settings");
    return { status: "invited", token, role: row.role, email: row.email, expiresAt: row.expiresAt };
  } catch (error) {
    return failure(error, "member.invite_failed");
  }
}

export async function revokeInviteAction(_prev: TeamActionState, formData: FormData): Promise<TeamActionState> {
  try {
    const actor = await requireMember();
    const id = formData.get("invitationId");
    if (typeof id !== "string" || !INVITE_ID.test(id)) return { status: "error", message: "Unknown invite." };
    const runtime = await getRuntime();
    await revokeInvite(runtime.organizations, actor, id);
    await recordAccessEvent(runtime.repo, actor.tenantId, "member.invite_revoked", { actor: actor.displayName.slice(0, 120), invitationId: id });
    revalidatePath("/settings");
    return { status: "done" };
  } catch (error) {
    return failure(error, "member.invite_revoke_failed");
  }
}

export async function changeRoleAction(_prev: TeamActionState, formData: FormData): Promise<TeamActionState> {
  try {
    const actor = await requireMember();
    if (limited(actor.userId)) return { status: "error", message: "Too many changes. Wait a minute." };
    const parsed = roleChangeSchema.safeParse({ userId: formData.get("userId"), role: formData.get("role") });
    if (!parsed.success) return { status: "error", message: "Unknown member or role." };
    const runtime = await getRuntime();
    const before = (await runtime.organizations.listMembers(actor.tenantId)).find((m) => m.id === parsed.data.userId)?.role;
    const member = await changeMemberRole(runtime.organizations, actor, parsed.data.userId, parsed.data.role);
    if (before !== member.role) {
      await recordAccessEvent(runtime.repo, actor.tenantId, "member.role_changed", {
        actor: actor.displayName.slice(0, 120),
        userId: member.id,
        from: before ?? "unknown",
        to: member.role,
      });
    }
    revalidatePath("/settings");
    return { status: "done" };
  } catch (error) {
    return failure(error, "member.role_change_failed");
  }
}

export async function removeMemberAction(_prev: TeamActionState, formData: FormData): Promise<TeamActionState> {
  try {
    const actor = await requireMember();
    const userId = formData.get("userId");
    const parsed = roleChangeSchema.shape.userId.safeParse(userId);
    if (!parsed.success) return { status: "error", message: "Unknown member." };
    const runtime = await getRuntime();
    const member = await removeMember(runtime.organizations, actor, parsed.data);
    await recordAccessEvent(runtime.repo, actor.tenantId, "member.removed", {
      actor: actor.displayName.slice(0, 120),
      userId: member.id,
      role: member.role,
    });
    revalidatePath("/settings");
    return { status: "done" };
  } catch (error) {
    return failure(error, "member.remove_failed");
  }
}

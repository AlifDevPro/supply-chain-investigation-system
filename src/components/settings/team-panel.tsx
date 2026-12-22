"use client";

import { useActionState, useRef, useState } from "react";
import { Clock, Link2, Mail, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import {
  changeRoleAction,
  inviteMemberAction,
  removeMemberAction,
  revokeInviteAction,
  type TeamActionState,
} from "@/app/(workspace)/settings/team-actions";
import { CopyField } from "@/components/common/copy-field";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/auth/roles";
import { formatDateTime } from "@/lib/format";
import { useOrigin } from "@/lib/hooks/use-origin";
import { cn } from "@/lib/utils";

export type MemberView = { id: string; displayName: string; email: string; role: string; signIn: string; disabled: boolean };
export type InvitationView = { id: string; role: string; email: string | null; createdAt: string; expiresAt: string };

const IDLE: TeamActionState = { status: "idle" };

const ROLE_POWERS: Record<Role, string[]> = {
  reviewer: ["Review cases"],
  procurement: ["Review cases", "Approve purchasing"],
  manager: ["Everything", "Team", "Connections"],
};

const selectClass =
  "h-8 rounded-md border border-input bg-background px-2 text-xs shadow-xs focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

function roleLabel(role: string): string {
  return (ROLE_LABEL as Record<string, string>)[role] ?? role;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function ErrorLine({ state }: { state: TeamActionState }) {
  return state.status === "error" ? (
    <p role="alert" className="text-xs text-status-conflicted">
      {state.message}
    </p>
  ) : null;
}

function InviteDialog() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(inviteMemberAction, IDLE);
  const [role, setRole] = useState<Role>("reviewer");
  const origin = useOrigin();
  const invited = state.status === "invited" ? state : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <UserPlus aria-hidden="true" />
          Invite
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite a member</DialogTitle>
          <DialogDescription>Single-use link · valid 7 days</DialogDescription>
        </DialogHeader>
        {invited ? (
          <div className="min-w-0 space-y-3" role="status">
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">{roleLabel(invited.role)}</span>
              <span className="rounded-full bg-muted px-2 py-0.5">{invited.email ?? "Any email"}</span>
              <span className="rounded-full bg-muted px-2 py-0.5">
                Expires <time dateTime={invited.expiresAt}>{formatDateTime(invited.expiresAt)}</time>
              </span>
            </div>
            <CopyField value={`${origin}/invite/${invited.token}`} label="Invite link" />
            <p className="text-xs text-muted-foreground">Shown once. Share it privately.</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form action={action} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-dense font-medium">Role</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {ROLES.map((r) => (
                  <label
                    key={r}
                    className={cn(
                      "flex cursor-pointer flex-col gap-1.5 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                      role === r ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                    )}
                  >
                    <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                    <span className="text-dense font-medium">{ROLE_LABEL[r]}</span>
                    <span className="flex flex-wrap gap-1">
                      {ROLE_POWERS[r].map((p) => (
                        <span key={p} className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          {p}
                        </span>
                      ))}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block space-y-1 text-dense">
              <span className="font-medium">
                Email <span className="font-normal text-muted-foreground">(optional, locks the link)</span>
              </span>
              <Input name="email" type="email" maxLength={120} placeholder="name@company.com" autoComplete="off" />
            </label>
            <ErrorLine state={state} />
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                <Link2 aria-hidden="true" />
                {pending ? "Creating…" : "Create link"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RoleSelect({ member }: { member: MemberView }) {
  const [state, action, pending] = useActionState(changeRoleAction, IDLE);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="userId" value={member.id} />
      <select
        name="role"
        defaultValue={member.role}
        disabled={pending}
        aria-label={`Role for ${member.displayName}`}
        className={selectClass}
        onChange={() => formRef.current?.requestSubmit()}
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>
      <ErrorLine state={state} />
    </form>
  );
}

function RemoveMember({ member }: { member: MemberView }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (prev: TeamActionState, form: FormData) => {
    const next = await removeMemberAction(prev, form);
    if (next.status === "done") setOpen(false);
    return next;
  }, IDLE);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" aria-label={`Remove ${member.displayName}`}>
          <Trash2 aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {member.displayName}?</DialogTitle>
          <DialogDescription>Access ends on their next request. Their past decisions stay in the audit trail.</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-3">
          <input type="hidden" name="userId" value={member.id} />
          <ErrorLine state={state} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending ? "Removing…" : "Remove"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RevokeInvite({ invitation }: { invitation: InvitationView }) {
  const [state, action, pending] = useActionState(revokeInviteAction, IDLE);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="invitationId" value={invitation.id} />
      <ErrorLine state={state} />
      <Button type="submit" size="sm" variant="ghost" disabled={pending} aria-label={`Revoke invite for ${invitation.email ?? roleLabel(invitation.role)}`}>
        {pending ? "Revoking…" : "Revoke"}
      </Button>
    </form>
  );
}

export function TeamPanel({
  members,
  invitations,
  viewerId,
  canManage,
}: {
  members: MemberView[];
  invitations: InvitationView[];
  viewerId: string | null;
  canManage: boolean;
}) {
  const active = members.filter((m) => !m.disabled);
  const removed = members.length - active.length;
  return (
    <Panel
      id="team"
      title="Team"
      icon={Users}
      actions={
        <>
          <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs tabular-nums">{active.length} active</span>
          {canManage ? <InviteDialog /> : null}
        </>
      }
      bodyClassName="space-y-5 p-0"
    >
      <ul className="divide-y" aria-label="Members">
        {active.map((m) => {
          const self = m.id === viewerId;
          return (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {initials(m.displayName)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-dense font-medium">
                  {m.displayName}
                  {self ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span> : null}
                </p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="truncate">{m.email}</span>
                  {m.signIn
                    .split(" + ")
                    .filter(Boolean)
                    .map((s) => (
                      <span key={s} className="rounded-full bg-muted px-1.5 py-0.5 text-[11px]">
                        {s}
                      </span>
                    ))}
                </p>
              </div>
              {canManage && !self ? (
                <div className="flex items-start gap-1">
                  <RoleSelect key={m.role} member={m} />
                  <RemoveMember member={m} />
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                  {m.role === "manager" ? <ShieldCheck aria-hidden="true" className="size-3.5" /> : null}
                  {roleLabel(m.role)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {invitations.length > 0 ? (
        <div className="border-t px-5 pt-4 pb-1">
          <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Open invites</h3>
          <ul className="divide-y" aria-label="Open invites">
            {invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full border border-dashed text-muted-foreground">
                  <Mail className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-dense">{i.email ?? "Anyone with the link"}</p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px]">{roleLabel(i.role)}</span>
                    <Clock aria-hidden="true" className="size-3" />
                    <time dateTime={i.expiresAt}>{formatDateTime(i.expiresAt)}</time>
                  </p>
                </div>
                {canManage ? <RevokeInvite invitation={i} /> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {removed > 0 ? <p className="px-5 pb-4 text-xs text-muted-foreground">{removed} removed</p> : <div className="pb-1" />}
    </Panel>
  );
}

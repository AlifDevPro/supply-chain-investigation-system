import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "./password";
import type { GovernanceRepository, StoredUser } from "@/lib/store/governance-types";
import type { Organization, OrganizationRepository } from "@/lib/store/organization-types";
import { UniqueViolationError } from "@/lib/store/types";

export class EmailTakenError extends Error {
  constructor() {
    super("An account with that email already exists. Sign in instead.");
    this.name = "EmailTakenError";
  }
}

export class GoogleAccountError extends Error {
  constructor(readonly reason: "unverified" | "disabled" | "conflict") {
    super(reason);
    this.name = "GoogleAccountError";
  }
}

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

function visible(value: string): string {
  return [...value].filter((ch) => ch >= " " && ch !== "\u007f").join("").trim().slice(0, 80);
}

function displayName(name: string, email: string): string {
  return visible(name) || visible(email.split("@")[0] ?? "") || "Reviewer";
}

/** Adds a reviewer to an existing organization. Role and tenant are not taken from the caller. */
export async function registerPasswordUser(params: {
  tenantId: string;
  email: string;
  displayName: string;
  password: string;
  governance: GovernanceRepository;
  now?: Date;
}): Promise<StoredUser> {
  const email = params.email.trim().toLowerCase();
  const now = (params.now ?? new Date()).toISOString();
  const existing = await params.governance.getUserByEmail(params.tenantId, email);
  if (existing) throw new EmailTakenError();
  const user: StoredUser = {
    tenantId: params.tenantId,
    id: `USR-${randomBytes(8).toString("hex")}`,
    email,
    displayName: displayName(params.displayName, email),
    role: "reviewer",
    passwordHash: await hashPassword(params.password),
    googleSub: null,
    disabledAt: null,
    createdAt: now,
    dataMode: "live",
  };
  try {
    await params.governance.upsertUser(user);
  } catch (error) {
    if (error instanceof UniqueViolationError) throw new EmailTakenError();
    throw error;
  }
  return user;
}

export function organizationSlug(name: string, suffix: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "org"}-${suffix}`;
}

function newOrganization(name: string, email: string, now: string): Organization {
  const id = `org-${randomBytes(8).toString("hex")}`;
  return {
    id,
    name: visible(name) || "My organization",
    slug: organizationSlug(name, id.slice(-6)),
    createdByEmail: email,
    createdAt: now,
  };
}

/**
 * Self-service sign-up: creates a new organization and makes the person its owner (manager).
 * The organization id is generated on the server; nothing about tenancy comes from the form.
 */
export async function registerOrganization(params: {
  organizationName: string;
  email: string;
  displayName: string;
  password: string;
  orgs: OrganizationRepository;
  now?: Date;
}): Promise<{ user: StoredUser; organization: Organization }> {
  const email = params.email.trim().toLowerCase();
  const now = (params.now ?? new Date()).toISOString();
  if (await params.orgs.findUserByEmail(email)) throw new EmailTakenError();
  const organization = newOrganization(params.organizationName, email, now);
  const user: StoredUser = {
    tenantId: organization.id,
    id: `USR-${randomBytes(8).toString("hex")}`,
    email,
    displayName: displayName(params.displayName, email),
    role: "manager",
    passwordHash: await hashPassword(params.password),
    googleSub: null,
    disabledAt: null,
    createdAt: now,
    dataMode: "live",
  };
  try {
    await params.orgs.createOrganizationWithOwner(organization, user);
  } catch (error) {
    if (error instanceof UniqueViolationError) throw new EmailTakenError();
    throw error;
  }
  return { user, organization };
}

/**
 * Finds or creates the account for a verified Google identity. An existing account (matched by Google subject,
 * then email, across organizations) keeps its organization and role. A new person gets a new organization.
 */
export async function accountFromGoogle(params: {
  identity: GoogleIdentity;
  orgs: OrganizationRepository;
  governance: GovernanceRepository;
  now?: Date;
}): Promise<StoredUser> {
  if (!params.identity.emailVerified) throw new GoogleAccountError("unverified");
  const email = params.identity.email.trim().toLowerCase();
  const sub = params.identity.sub.trim();
  const bySub = await params.orgs.findUserByGoogleSub(sub);
  if (bySub) {
    if (bySub.disabledAt) throw new GoogleAccountError("disabled");
    return bySub;
  }
  const byEmail = await params.orgs.findUserByEmail(email);
  if (byEmail) {
    if (byEmail.disabledAt) throw new GoogleAccountError("disabled");
    if (byEmail.googleSub && byEmail.googleSub !== sub) throw new GoogleAccountError("conflict");
    await params.governance.linkGoogleSub(byEmail.tenantId, byEmail.id, sub);
    return { ...byEmail, googleSub: sub };
  }
  const now = (params.now ?? new Date()).toISOString();
  const name = displayName(params.identity.name, email);
  const domain = email.split("@")[1] ?? "";
  const organization = newOrganization(domain && !/^(gmail|googlemail)\./.test(domain) ? domain : `${name}'s organization`, email, now);
  const user: StoredUser = {
    tenantId: organization.id,
    id: `USR-${createHash("sha256").update(sub).digest("hex").slice(0, 16)}`,
    email,
    displayName: name,
    role: "manager",
    passwordHash: null,
    googleSub: sub,
    disabledAt: null,
    createdAt: now,
    dataMode: "live",
  };
  try {
    await params.orgs.createOrganizationWithOwner(organization, user);
  } catch (error) {
    if (error instanceof UniqueViolationError) throw new GoogleAccountError("conflict");
    throw error;
  }
  return user;
}

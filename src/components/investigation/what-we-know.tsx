import { CircleQuestionMark, Split } from "lucide-react";
import { CLAIM_STATE_CONFIG } from "@/components/status/claim-state-badge";
import { StatusDot } from "@/components/status/chip";
import type { Claim, ClaimState, Conflict, UnknownItem } from "@/lib/domain";
import { readableCaseText } from "@/lib/investigation/display-text";
import { EvidenceRef } from "./evidence-ref";

/** Groups in reading order, each with a plain heading. Every claim keeps its state; nothing is merged into a score. */
const GROUPS: Array<{ state: ClaimState; title: string }> = [
  { state: "verified", title: "Confirmed by your records" },
  { state: "reported", title: "Reported, not yet confirmed" },
  { state: "inferred", title: "Worked out from the records" },
  { state: "conflicted", title: "Sources disagree" },
  { state: "stale", title: "May be out of date" },
  { state: "assumed", title: "Assumed for now" },
  { state: "unknown", title: "Not known" },
];

function groupClaims(claims: Claim[]) {
  const groups: Array<{ key: string; statement: string; bases: string[]; evidenceIds: string[]; count: number }> = [];
  for (const claim of claims) {
    const statement = readableCaseText(claim.statement);
    const existing = groups.find((group) => group.statement === statement);
    if (existing) {
      existing.count += 1;
      existing.bases.push(readableCaseText(claim.basis));
      for (const id of claim.evidenceIds) {
        if (!existing.evidenceIds.includes(id)) existing.evidenceIds.push(id);
      }
    } else {
      groups.push({
        key: claim.id,
        statement,
        bases: [readableCaseText(claim.basis)],
        evidenceIds: [...claim.evidenceIds],
        count: 1,
      });
    }
  }
  return groups;
}

function ClaimGroup({ state, title, claims, onOpenEvidence }: { state: ClaimState; title: string; claims: Claim[]; onOpenEvidence: (id: string) => void }) {
  const config = CLAIM_STATE_CONFIG[state];
  const id = `claims-${state}`;
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="flex items-center gap-2 text-sm font-semibold tracking-tight">
        <StatusDot tone={config.tone} Icon={config.Icon} />
        {title}
        <span className="sr-only">({config.label})</span>
        <span className="num text-sm font-normal text-muted-foreground">{claims.length}</span>
      </h3>
      <ul className="investigation-list">
        {groupClaims(claims).map((group) => (
          <li key={group.key} className="investigation-card flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <p className="min-w-0 flex-1 text-sm leading-6 text-foreground">
              {group.statement}
              {group.count > 1 ? <span className="ml-1.5 text-xs text-muted-foreground">×{group.count}</span> : null}
            </p>
            {group.bases.map((basis, index) => (
              <p key={`${group.key}-${index}`} className="sr-only">
                {basis}
              </p>
            ))}
            {group.evidenceIds.length ? (
              <div className="flex flex-wrap items-center gap-1">
                {group.evidenceIds.map((e) => (
                  <EvidenceRef key={e} id={e} onOpen={onOpenEvidence} />
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * What the investigation established, grouped by verification state in plain words, then where sources disagree
 * and what is still missing. "None recorded" describes this case's records only.
 */
export function WhatWeKnow({
  claims,
  conflicts,
  unknowns,
  onOpenEvidence,
}: {
  claims: Claim[];
  conflicts: Conflict[];
  unknowns: UnknownItem[];
  onOpenEvidence: (id: string) => void;
}) {
  const scan = [
    ...GROUPS.map((g) => ({
      key: g.state,
      href: `#claims-${g.state}`,
      title: CLAIM_STATE_CONFIG[g.state].label,
      count: claims.filter((c) => c.state === g.state).length,
      Icon: CLAIM_STATE_CONFIG[g.state].Icon,
      tone: CLAIM_STATE_CONFIG[g.state].tone,
    })).filter((item) => item.count > 0),
    ...(conflicts.length && !claims.some((c) => c.state === "conflicted")
      ? [{ key: "conflicts", href: "#conflicts-h", title: "Conflicted", count: conflicts.length, Icon: Split, tone: "bad" as const }]
      : []),
    ...(unknowns.length
      ? [{ key: "missing", href: "#unknowns-h", title: "Missing", count: unknowns.length, Icon: CircleQuestionMark, tone: "muted" as const }]
      : []),
  ];

  return (
    <div className="space-y-6">
      {scan.length ? (
        <ul className="investigation-scan" aria-label="Finding counts">
          {scan.map((item) => (
            <li key={item.key}>
              <a href={item.href} className="investigation-scan-item">
                <StatusDot tone={item.tone} Icon={item.Icon} />
                <span className="investigation-scan-count">{item.count}</span>
                <span className="text-xs text-muted-foreground">{item.title}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      {claims.length === 0 ? <p className="text-sm leading-6 text-muted-foreground">No findings are recorded for this case yet.</p> : null}
      {GROUPS.map((g) => {
        const list = claims.filter((c) => c.state === g.state);
        return list.length ? <ClaimGroup key={g.state} {...g} claims={list} onOpenEvidence={onOpenEvidence} /> : null;
      })}

      {conflicts.length > 0 ? (
        <section aria-labelledby="conflicts-h" className="space-y-2">
          <h3 id="conflicts-h" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <Split aria-hidden="true" className="size-4 text-status-conflicted" />
            Where the sources disagree
          </h3>
          {conflicts.map((c) => (
            <div key={c.id} className="investigation-card">
              <p className="text-sm leading-6 font-medium">{c.description}</p>
              <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                {c.sides.map((s) => (
                  <li key={s.evidenceId} className="space-y-1">
                    <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{s.sourceLabel}</div>
                    <div className="text-sm leading-6 text-foreground">{s.reportedValue}</div>
                    <EvidenceRef id={s.evidenceId} onOpen={onOpenEvidence} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}

      <section aria-labelledby="unknowns-h" className="space-y-2">
        <h3 id="unknowns-h" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
          <CircleQuestionMark aria-hidden="true" className="size-4 text-status-unknown" />
          Still missing <span className="num text-sm font-normal text-muted-foreground">{unknowns.length}</span>
        </h3>
        {unknowns.length === 0 ? (
          <p className="text-sm leading-6 text-muted-foreground">Nothing missing is recorded for this case.</p>
        ) : (
          <ul className="investigation-list">
            {unknowns.map((u) => (
              <li key={u.id} className="investigation-card">
                <p className="text-sm leading-6 font-medium text-foreground">{u.description}</p>
                <p className="sr-only">{u.whyItMatters}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Database, KeyRound, Lock, ShieldCheck, ShieldOff } from "lucide-react";
import { InfoHint } from "@/components/common/info-hint";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/common/data-table";
import { Phase5ExportButton } from "@/components/common/phase-disabled";
import { EventStatus } from "@/components/status/event-status";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { filterAudit, type AuditRow } from "@/lib/derive";
import { formatDateTime } from "@/lib/format";

export type InspectionView = {
  migrations: Array<{ name: string; appliedAt: string }>;
  tables: Array<{ table: string; rowLevelSecurity: boolean; mutationGuard: string }>;
};

const COLUMNS: ColumnDef<AuditRow, unknown>[] = [
  {
    id: "at",
    header: "When",
    accessorFn: (r) => r.at,
    cell: ({ row }) => (
      <time dateTime={row.original.at} className="font-mono text-xs">
        {formatDateTime(row.original.at)}
      </time>
    ),
  },
  { id: "actor", header: "Actor", accessorFn: (r) => r.actor, cell: ({ row }) => <span className="text-dense">{row.original.actor}</span> },
  { id: "action", header: "Action", accessorFn: (r) => r.action, cell: ({ row }) => <span className="text-dense">{row.original.action}</span> },
  {
    id: "target",
    header: "Target",
    accessorFn: (r) => r.target,
    cell: ({ row }) =>
      row.original.caseId ? (
        <Link href={`/investigations/${row.original.caseId}`} className="font-mono text-xs text-primary underline-offset-2 hover:underline">
          {row.original.target}
        </Link>
      ) : (
        <span className="font-mono text-xs">{row.original.target}</span>
      ),
  },
  {
    id: "outcome",
    header: "Outcome",
    accessorFn: (r) => r.outcome,
    cell: ({ row }) => <EventStatus status={row.original.outcome} />,
  },
];

function PostureChip({ Icon, label, hint, warn = false }: { Icon: typeof Lock; label: string; hint: React.ReactNode; warn?: boolean }) {
  return (
    <li
      className={
        warn
          ? "inline-flex items-center gap-1.5 rounded-full bg-status-stale/10 py-1 pr-1.5 pl-3 text-dense font-medium text-status-stale"
          : "inline-flex items-center gap-1.5 rounded-full bg-card/80 py-1 pr-1.5 pl-3 text-dense font-medium shadow-xs"
      }
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {label}
      <InfoHint label={label} contentClassName="max-h-80 max-w-sm overflow-y-auto">
        {hint}
      </InfoHint>
    </li>
  );
}

/** Security facts as chips. Table-level detail is one click away; nothing here is a penetration-test result. */
function SecurityPosture({ inspection, storeMode }: { inspection: InspectionView | null; storeMode: string }) {
  const tables = inspection?.tables ?? [];
  const rlsOn = tables.filter((t) => t.rowLevelSecurity).length;
  const guarded = tables.filter((t) => t.mutationGuard !== "none").length;
  return (
    <section
      aria-labelledby="security-posture-title"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-calm-panel-border bg-calm-panel px-5 py-4 text-calm-panel-foreground"
    >
      <h2 id="security-posture-title" className="flex items-center gap-2 font-serif text-lg font-semibold">
        <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
        Security posture
        <InfoHint label="Security posture">Facts read from the database when one is configured. This is not a penetration-test result.</InfoHint>
      </h2>
      <ul className="flex flex-1 flex-wrap gap-2" aria-label="Security facts">
        <PostureChip Icon={Database} label={`Store: ${storeMode}`} hint="Where this process reads and writes records." />
        <PostureChip
          Icon={KeyRound}
          label="Org-scoped sessions"
          hint="Signed session cookie scoped to one organization; the member and role are re-read from the database on every request. Ingest and MCP use organization API keys."
        />
        {inspection ? (
          <>
            <PostureChip
              Icon={rlsOn === tables.length ? Lock : ShieldOff}
              warn={rlsOn !== tables.length}
              label={`RLS ${rlsOn}/${tables.length} tables`}
              hint={
                <ul className="space-y-1" aria-label="Table security">
                  {tables.map((t) => (
                    <li key={t.table} className="flex justify-between gap-3">
                      <span className="font-mono text-xs">{t.table}</span>
                      <span className="text-xs text-muted-foreground">
                        RLS {t.rowLevelSecurity ? "on" : "off"} · {t.mutationGuard.replaceAll("_", " ")}
                      </span>
                    </li>
                  ))}
                </ul>
              }
            />
            <PostureChip Icon={Lock} label={`${guarded} guarded tables`} hint="Tables with append-only or immutability triggers that reject updates and deletes." />
          </>
        ) : (
          <PostureChip
            Icon={ShieldOff}
            warn
            label="Catalog not read"
            hint="RLS and append-only triggers are only read from Postgres. This process is not using a database catalog."
          />
        )}
      </ul>
    </section>
  );
}

export function AuditView({
  rows,
  inspection,
  storeMode,
}: {
  rows: AuditRow[];
  inspection: InspectionView | null;
  storeMode: string;
}) {
  const actors = useMemo(() => [...new Set(rows.map((r) => r.actor))].sort(), [rows]);
  const types = useMemo(() => [...new Set(rows.map((r) => r.type))].sort(), [rows]);
  const cases = useMemo(() => [...new Set(rows.map((r) => r.caseId).filter((x): x is string => Boolean(x)))].sort(), [rows]);
  const [actor, setActor] = useState("all");
  const [type, setType] = useState("all");
  const [caseId, setCaseId] = useState("all");
  const shown = useMemo(
    () =>
      filterAudit(rows, {
        actor: actor === "all" ? undefined : actor,
        type: type === "all" ? undefined : (type as AuditRow["type"]),
        caseId: caseId === "all" ? undefined : caseId,
      }),
    [rows, actor, type, caseId],
  );

  return (
    <div className="space-y-5">
      <SecurityPosture inspection={inspection} storeMode={storeMode} />

      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 basis-40 space-y-1 text-xs text-muted-foreground sm:flex-none">
          Actor
          <Select value={actor} onValueChange={setActor}>
            <SelectTrigger className="w-full sm:w-56" aria-label="Filter by actor"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              {actors.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className="min-w-0 flex-1 basis-40 space-y-1 text-xs text-muted-foreground sm:flex-none">
          Event type
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-full sm:w-56" aria-label="Filter by event type"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              {types.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className="min-w-0 flex-1 basis-40 space-y-1 text-xs text-muted-foreground sm:flex-none">
          Case
          <Select value={caseId} onValueChange={setCaseId}>
            <SelectTrigger className="w-full sm:w-40" aria-label="Filter by case"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              {cases.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <Phase5ExportButton />
      </div>
      <DataTable data={shown} columns={COLUMNS} caption="Audit trail from append-only events" getRowId={(r) => r.id} pageSize={12} />
    </div>
  );
}

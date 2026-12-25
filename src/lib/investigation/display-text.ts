import { formatDateTime } from "@/lib/format";

/** Display-only wording for stored investigation phrases. Stored summaries and review reasons stay unchanged. */
export function readableCaseText(value: string): string {
  return value
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, (iso) => formatDateTime(iso))
    .replace(/\b(\d+) linked signal\(s\)/g, (_, n: string) => `${n} linked ${n === "1" ? "signal" : "signals"}`)
    .replace(/\b(\d+) production order\(s\)/g, (_, n: string) => `${n} production ${n === "1" ? "order" : "orders"}`)
    .replace(/\b(\d+) order\(s\)/g, (_, n: string) => `${n} ${n === "1" ? "order" : "orders"}`)
    .replace(/\b(\d+) day\(s\)/g, (_, n: string) => `${n} ${n === "1" ? "day" : "days"}`)
    .replace(/\b(\d+) conflict\(s\)/g, (_, n: string) => `${n} ${n === "1" ? "conflict" : "conflicts"}`)
    .replace(/\b(\d+) open unknown\(s\)/g, (_, n: string) => `${n} open ${n === "1" ? "unknown" : "unknowns"}`)
    .replace(/\b(\d+) unknown\(s\)/g, (_, n: string) => `${n} ${n === "1" ? "unknown" : "unknowns"}`)
    .replace(/basis: reported delay/g, "based on the reported delay")
    .replace(/basis: ([a-z ]+)/g, "based on $1");
}

const REVIEW_REASON: Record<string, string> = {
  "triage requires review": "The first check asked for a person to review this.",
  "shortage is provisional": "The shortage figure is provisional.",
  "shortage is incalculable": "The shortage cannot be calculated from the available records.",
  "delivery risk is provisional": "Delivery timing is provisional.",
  "delivery risk is incalculable": "Delivery timing cannot be calculated from the available records.",
};

export function readableReviewReason(value: string): string {
  const mapped = REVIEW_REASON[value];
  if (mapped) return mapped;
  const conflicts = value.match(/^(\d+) conflict\(s\) between sources$/);
  if (conflicts) {
    const n = conflicts[1]!;
    return n === "1" ? "1 source conflict still needs review." : `${n} source conflicts still need review.`;
  }
  const unknowns = value.match(/^(\d+) open unknown\(s\)$/);
  if (unknowns) {
    const n = unknowns[1]!;
    return n === "1" ? "1 fact is still unknown." : `${n} facts are still unknown.`;
  }
  return readableCaseText(value);
}

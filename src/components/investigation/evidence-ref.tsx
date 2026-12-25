"use client";

import { createContext, useContext } from "react";
import { FileText } from "lucide-react";

/** Evidence titles by id, provided by the workspace so a reference reads as its source, not as an id. */
export const EvidenceTitles = createContext<ReadonlyMap<string, string>>(new Map());

/** An icon button that opens the source excerpt drawer for one evidence item. */
export function EvidenceRef({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  const title = useContext(EvidenceTitles).get(id) ?? "Source record";
  return (
    <button
      type="button"
      onClick={() => onOpen(id)}
      aria-label={`Open source: ${title}`}
      title={title}
      className="inline-flex size-8 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <FileText aria-hidden="true" className="size-3.5" />
    </button>
  );
}

import { cn } from "@/lib/utils";

/**
 * Page heading. The sidebar and breadcrumb already name the page, so the title is visually hidden but stays the
 * page's h1 for screen readers. Page-level `actions` (buttons) render in a right-aligned row when given.
 */
export function PageHeader({
  title,
  actions,
  className,
}: {
  title: string;
  /** Kept for call sites; the visible description was removed with the visible title. */
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
  className?: string;
}) {
  return (
    <>
      <h1 className="sr-only">{title}</h1>
      {actions ? <div className={cn("flex flex-wrap items-center justify-end gap-2", className)}>{actions}</div> : null}
    </>
  );
}

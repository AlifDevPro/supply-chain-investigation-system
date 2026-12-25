import type { LucideIcon } from "lucide-react";

/** A reading section on the investigation page. Grouped by icon, title and spacing. */
export function CaseSection({
  id,
  title,
  icon: Icon,
  children,
}: {
  id: string;
  title: string;
  icon?: LucideIcon;
  children: React.ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className="min-w-0">
      <h2 id={headingId} className="investigation-section-title">
        {Icon ? <Icon aria-hidden="true" className="size-4 text-muted-foreground" /> : null}
        {title}
      </h2>
      {children}
    </section>
  );
}

import type { LucideIcon } from "lucide-react";
import { useId } from "react";
import { InfoHint } from "@/components/common/info-hint";
import { StatusDot } from "@/components/status/chip";
import { cn } from "@/lib/utils";

/**
 * Soft "float" content region with a heading. Renders a labelled <section> so screen-reader users can
 * navigate by landmark/heading. The optional description is behind an info button next to the title.
 */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  headingLevel = 2,
  icon,
  id,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  headingLevel?: 2 | 3;
  /** Optional icon tile shown before the title. */
  icon?: LucideIcon;
  id?: string;
}) {
  const autoId = useId();
  const headingId = `${id ?? autoId}-title`;
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <section id={id} aria-labelledby={headingId} className={cn("min-w-0 rounded-2xl bg-card shadow-float", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b border-border/70 px-5 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          {icon ? <StatusDot tone="moss" Icon={icon} size="lg" className="mt-0.5" /> : null}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Heading id={headingId} className="text-base font-semibold text-foreground">
                {title}
              </Heading>
              {description ? <InfoHint label={typeof title === "string" ? title : "this section"}>{description}</InfoHint> : null}
            </div>
          </div>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

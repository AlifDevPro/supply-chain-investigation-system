import { InfoHint } from "@/components/common/info-hint";
import { cn } from "@/lib/utils";

/**
 * Page title block. The serif title is the one editorial element in the system. The description sits behind an
 * info button so pages stay scannable; it remains one click (or Enter) away for every user.
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-1 pb-2", className)}>
      <div className="min-w-0 space-y-1.5">
        {eyebrow ? (
          <div className="text-xs font-medium tracking-wide text-text-tertiary uppercase">{eyebrow}</div>
        ) : null}
        <div className="flex items-center gap-2">
          <h1 className="font-serif text-[1.875rem] leading-tight font-semibold tracking-tight text-balance text-foreground">{title}</h1>
          {description ? <InfoHint label={title}>{description}</InfoHint> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

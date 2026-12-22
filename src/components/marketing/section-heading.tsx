import { cn } from "@/lib/utils";

export function SectionHeading({
  id,
  eyebrow,
  title,
  subtitle,
  className,
}: {
  id: string;
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto max-w-2xl text-center", className)}>
      {eyebrow ? <p className="text-xs text-muted-foreground">{eyebrow}</p> : null}
      <h2 id={id} className="mt-3 font-serif text-3xl leading-tight font-semibold tracking-tight text-balance md:text-[2.5rem]">
        {title}
      </h2>
      {subtitle ? <p className="mx-auto mt-4 max-w-xl text-sm text-muted-foreground">{subtitle}</p> : null}
    </div>
  );
}

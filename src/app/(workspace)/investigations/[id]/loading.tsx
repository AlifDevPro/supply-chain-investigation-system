import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="space-y-5">
      <p className="text-sm text-muted-foreground">Opening investigation…</p>
      <div className="grid gap-6 xl:grid-cols-[17.25rem_minmax(0,1fr)_18.5rem]">
        <div className="flex flex-col items-center gap-3">
          <Skeleton className="h-4 w-36 self-start animate-none" />
          <Skeleton className="size-[5.5rem] rounded-full animate-none" />
          <Skeleton className="h-6 w-40 animate-none" />
          <Skeleton className="h-4 w-24 animate-none" />
          <Skeleton className="h-10 w-full animate-none" />
          <Skeleton className="h-32 w-full animate-none" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-9 w-full animate-none" />
          <Skeleton className="h-24 w-full animate-none" />
          <Skeleton className="h-32 w-full animate-none" />
          <Skeleton className="h-24 w-full animate-none" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-5 w-24 animate-none" />
          <Skeleton className="h-16 w-full animate-none" />
          <Skeleton className="h-16 w-full animate-none" />
          <Skeleton className="h-5 w-24 animate-none" />
          <Skeleton className="h-14 w-full animate-none" />
        </div>
      </div>
    </div>
  );
}

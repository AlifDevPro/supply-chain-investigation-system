import { Button } from "@/components/ui/button";

export function GoogleSignIn({ next, configured, label, invite }: { next: string; configured: boolean; label: string; invite?: string }) {
  if (!configured) {
    return (
      <div className="space-y-2">
        <Button type="button" variant="outline" className="w-full" disabled aria-describedby="google-disabled">
          {label}
        </Button>
        <p id="google-disabled" className="text-xs text-muted-foreground">
          Google sign-in is not configured on this server.
        </p>
      </div>
    );
  }
  const href = `/api/auth/google?next=${encodeURIComponent(next)}${invite ? `&invite=${encodeURIComponent(invite)}` : ""}`;
  return (
    <Button variant="outline" className="w-full" asChild>
      <a href={href}>{label}</a>
    </Button>
  );
}

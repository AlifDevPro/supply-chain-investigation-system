import { Ban, Lock, ShieldCheck, UserCheck } from "lucide-react";
import { InfoHint } from "@/components/common/info-hint";
import { cn } from "@/lib/utils";

const FACTS = [
  { title: "Read-only", Icon: ShieldCheck, body: "Gmail uses gmail.readonly; Zoho uses READ scopes only. Nothing is sent, edited or approved in your systems." },
  { title: "Encrypted tokens", Icon: Lock, body: "OAuth tokens and your own app secrets are sealed with AES-256-GCM, bound to your organization. The browser never sees them." },
  { title: "Managers only", Icon: UserCheck, body: "Connecting, syncing and disconnecting are checked on the server against your current role." },
  { title: "Messages are data", Icon: Ban, body: "Email text is evidence of what a supplier reported. Instructions inside it are never followed." },
] as const;

/** Controls this deployment actually enforces, as four chips with the detail one click away. */
export function SecureByDefault({ encryptionConfigured }: { encryptionConfigured: boolean }) {
  return (
    <section
      aria-labelledby="secure-title"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-calm-panel-border bg-calm-panel px-5 py-4 text-calm-panel-foreground"
    >
      <h2 id="secure-title" className="flex items-center gap-2 font-serif text-lg font-semibold">
        <ShieldCheck className="size-5 text-spark" aria-hidden="true" />
        Secure by default
      </h2>
      <ul className="flex flex-1 flex-wrap gap-2" aria-label="Security controls">
        {FACTS.map(({ title, Icon, body }) => (
          <li key={title} className="inline-flex items-center gap-1.5 rounded-full bg-card/80 py-1 pr-1.5 pl-3 text-dense font-medium shadow-xs">
            <Icon aria-hidden="true" className="size-3.5 text-spark" />
            {title}
            <InfoHint label={title}>{body}</InfoHint>
          </li>
        ))}
      </ul>
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
          encryptionConfigured ? "bg-status-verified/10 text-status-verified" : "bg-status-stale/10 text-status-stale",
        )}
      >
        <Lock aria-hidden="true" className="size-3.5" />
        {encryptionConfigured ? "Vault key set" : "Vault key missing"}
      </span>
    </section>
  );
}

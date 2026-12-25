"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import { BarChart3, ClipboardCheck, Maximize2, Siren, X, type LucideIcon } from "lucide-react";
import { LogoMark } from "@/components/shell/logo";
import { MAX_QUESTION_CHARS } from "@/lib/assistant/types";
import { cn } from "@/lib/utils";
import { ChatComposer } from "./chat-composer";

const QUICK: Array<{ Icon: LucideIcon; text: string }> = [
  { Icon: ClipboardCheck, text: "Which cases are waiting for review?" },
  { Icon: Siren, text: "Which investigations are critical right now?" },
  { Icon: BarChart3, text: "Show recent signals by triage outcome" },
];

/**
 * Floating Ask AI button (bottom right, also ⌘K / Ctrl+K). It only collects a question and opens Ask AI with it;
 * the Ask AI page sends it to the server. Hidden on the Ask AI page itself.
 */
export function AskAiLauncher() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const onAssistant = pathname === "/assistant" || pathname.startsWith("/assistant/");

  useEffect(() => {
    if (onAssistant) return;
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAssistant]);

  if (onAssistant) return null;

  function ask(question: string) {
    const q = question.trim();
    if (q.length < 3) return;
    setOpen(false);
    setDraft("");
    router.push(`/assistant?q=${encodeURIComponent(q.slice(0, MAX_QUESTION_CHARS))}`);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen} modal={false}>
      <DialogPrimitive.Trigger asChild>
        <button
          type="button"
          aria-keyshortcuts="Meta+K Control+K"
          aria-label={open ? "Close Ask AI" : "Ask AI"}
          title="Ask AI (⌘K)"
          className={cn(
            "fixed right-5 bottom-5 z-40 flex h-12 items-center gap-2 rounded-full bg-primary pr-5 pl-3 text-sm font-medium text-primary-foreground shadow-float-lg",
            "transition-transform hover:-translate-y-0.5 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0",
            open && "pr-3",
          )}
        >
          <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-primary-foreground">
            {open ? <X className="size-4 text-primary" /> : <LogoMark className="size-5" />}
          </span>
          {open ? null : <span>Ask AI</span>}
        </button>
      </DialogPrimitive.Trigger>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          onInteractOutside={(e) => {
            if ((e.target as HTMLElement | null)?.closest?.("[aria-keyshortcuts]")) e.preventDefault();
          }}
          className={cn(
            "fixed right-5 bottom-20 z-50 flex max-h-[calc(100dvh-6.5rem)] w-[min(25rem,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-3xl border border-border/70 bg-card shadow-float-lg",
            "origin-bottom-right data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
          )}
        >
          <header className="flex items-center gap-3 border-b border-border/60 px-4 py-3">
            <LogoMark className="size-8" />
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-sm font-semibold">Ask AI</DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-xs text-muted-foreground">
                Read-only answers from your records
              </DialogPrimitive.Description>
            </div>
            <Link
              href="/assistant"
              onClick={() => setOpen(false)}
              aria-label="Open full Ask AI"
              title="Open full Ask AI"
              className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Maximize2 aria-hidden="true" className="size-4" />
            </Link>
            <DialogPrimitive.Close
              aria-label="Close"
              className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <X aria-hidden="true" className="size-4" />
            </DialogPrimitive.Close>
          </header>

          <div className="min-h-0 space-y-3 overflow-y-auto px-4 pt-5 pb-3">
            <p className="text-lg font-semibold tracking-tight">What can I help with?</p>
            <ul className="space-y-1.5" aria-label="Quick questions">
              {QUICK.map(({ Icon, text }) => (
                <li key={text}>
                  <button
                    type="button"
                    onClick={() => ask(text)}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-muted/50 px-3 py-2 text-left text-dense text-foreground hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <form
            className="px-3 pb-3"
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <ChatComposer id="ask-ai-launcher-input" value={draft} onChange={setDraft} autoFocus placeholder="Ask anything" className="shadow-none" />
            <p className="mt-2 text-center text-[11px] text-muted-foreground">AI can make mistakes. Figures come from your records.</p>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

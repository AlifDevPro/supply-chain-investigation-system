"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { MAX_QUESTION_CHARS } from "@/lib/assistant/types";

/** Header prompt (⌘K / Ctrl+K). It only navigates to Ask AI with the question; the page asks the server. */
export function AskAiBar() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function submit(form: HTMLFormElement) {
    const q = String(new FormData(form).get("q") ?? "").trim();
    if (q.length < 3) return;
    setOpen(false);
    router.push(`/assistant?q=${encodeURIComponent(q.slice(0, MAX_QUESTION_CHARS))}`);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5 text-muted-foreground" aria-keyshortcuts="Meta+K Control+K">
          <Sparkles aria-hidden="true" className="text-primary" />
          <span className="hidden sm:inline">Ask AI</span>
          <kbd className="hidden rounded border bg-muted px-1 font-mono text-[10px] leading-4 md:inline">⌘K</kbd>
        </Button>
      </DialogTrigger>
      <DialogContent className="top-[18%] translate-y-0 gap-3 p-4 sm:max-w-xl" showCloseButton={false}>
        <DialogTitle className="flex items-center gap-1.5 text-sm font-medium">
          <Sparkles aria-hidden="true" className="size-4 text-primary" />
          Ask AI
        </DialogTitle>
        <DialogDescription className="text-xs">Read-only answers from your organization&apos;s records.</DialogDescription>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(e.currentTarget);
          }}
          className="flex items-center gap-2 rounded-xl border border-border-strong bg-card px-3 py-2 shadow-[0_0_0_4px_var(--primary-subtle)] focus-within:border-primary/60"
        >
          <label htmlFor="ask-ai-bar-input" className="sr-only">
            Question
          </label>
          <input
            id="ask-ai-bar-input"
            name="q"
            autoFocus
            required
            minLength={3}
            maxLength={MAX_QUESTION_CHARS}
            autoComplete="off"
            placeholder="Which cases are waiting for review?"
            className="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <Button type="submit" size="icon-sm" aria-label="Ask">
            <ArrowUp aria-hidden="true" />
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

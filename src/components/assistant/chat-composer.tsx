"use client";

import { useLayoutEffect, useRef } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { MAX_QUESTION_CHARS } from "@/lib/assistant/types";
import { cn } from "@/lib/utils";

const MAX_HEIGHT_PX = 200;

/**
 * Rounded prompt box with an auto-growing textarea and a round send button. Enter sends, Shift+Enter adds a line.
 * Must sit inside a <form>; the textarea is submitted as `question`.
 */
export function ChatComposer({
  id,
  value,
  onChange,
  disabled = false,
  pending = false,
  placeholder = "Ask anything about your operations",
  autoFocus = false,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  pending?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const canSend = !disabled && !pending && value.trim().length >= 3;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [value]);

  return (
    <div
      className={cn(
        "flex items-end gap-2 rounded-[26px] border border-border-strong bg-card py-2 pr-2 pl-5 shadow-float transition-colors focus-within:border-primary/40",
        disabled && "opacity-70",
        className,
      )}
    >
      <label htmlFor={id} className="sr-only">
        Question
      </label>
      <textarea
        id={id}
        ref={ref}
        name="question"
        rows={1}
        required
        minLength={3}
        maxLength={MAX_QUESTION_CHARS}
        disabled={disabled}
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (canSend) e.currentTarget.form?.requestSubmit();
          }
        }}
        className="max-h-[200px] min-h-9 flex-1 resize-none bg-transparent py-1.5 text-[15px] leading-6 outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
      />
      <button
        type="submit"
        disabled={!canSend}
        aria-label={pending ? "Answering" : "Send"}
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-muted-foreground/25 disabled:text-background"
      >
        {pending ? <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : <ArrowUp aria-hidden="true" className="size-[18px]" strokeWidth={2.5} />}
      </button>
    </div>
  );
}

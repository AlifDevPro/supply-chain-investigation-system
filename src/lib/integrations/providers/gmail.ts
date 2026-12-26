import { z } from "zod";
import { signalInputSchema, type SignalInput } from "@/lib/domain/signal-input";
import { AdapterFetchError, fetchProviderJson } from "../fetch";
import { MAX_RECORDS_PER_SYNC, type AccountIdentity, type ProviderAdapter, type ProviderCall, type SyncBatch, type SyncContext } from "./types";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
/** Gmail's system inbox label. New connections read the inbox, filtered to supply-related mail. */
export const INBOX_LABEL = "INBOX";
export const DEFAULT_GMAIL_LABEL = INBOX_LABEL;
/** Default of earlier connections. When this label does not exist in the mailbox, the inbox is read instead. */
export const LEGACY_DEFAULT_LABEL = "Suppliers";
/** Gmail tabs that never carry supplier mail. Messages with these labels are skipped when reading the inbox. */
const SKIPPED_CATEGORIES = ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_UPDATES", "CATEGORY_FORUMS"];
/** First sync (no cursor) only looks back this far. */
export const INITIAL_LOOKBACK_DAYS = 14;
const EXCERPT_MAX = 600;

const profileSchema = z.object({ emailAddress: z.string().email().max(200), historyId: z.string().regex(/^\d{1,30}$/) });
const labelsSchema = z.object({ labels: z.array(z.object({ id: z.string().max(200), name: z.string().max(300) })).max(2000).default([]) });
const listSchema = z.object({ messages: z.array(z.object({ id: z.string().max(64) })).max(500).optional() });
const historySchema = z.object({
  historyId: z.string().regex(/^\d{1,30}$/),
  nextPageToken: z.string().max(500).optional(),
  history: z
    .array(
      z.object({
        id: z.string().regex(/^\d{1,30}$/),
        messagesAdded: z.array(z.object({ message: z.object({ id: z.string().max(64) }) })).optional(),
      }),
    )
    .max(500)
    .optional(),
});

/** Collects message ids from history records in order, stopping at the cap so the cursor can resume exactly there. */
export function collectFromHistory(history: z.infer<typeof historySchema>, cap: number): { ids: string[]; cursor: string; complete: boolean } {
  const ids = new Set<string>();
  let cursor: string | null = null;
  for (const record of history.history ?? []) {
    const added = (record.messagesAdded ?? []).map((m) => m.message.id).filter((id) => !ids.has(id));
    if (ids.size + added.length > cap && ids.size > 0) {
      return { ids: [...ids], cursor: cursor ?? history.historyId, complete: false };
    }
    for (const id of added.slice(0, cap)) ids.add(id);
    cursor = record.id;
  }
  if (history.nextPageToken) return { ids: [...ids], cursor: cursor ?? history.historyId, complete: false };
  return { ids: [...ids], cursor: history.historyId, complete: true };
}

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };
const partSchema: z.ZodType<Part> = z.lazy(() =>
  z.object({
    mimeType: z.string().max(200).optional(),
    body: z.object({ data: z.string().optional() }).optional(),
    parts: z.array(partSchema).max(50).optional(),
  }),
);
const messageSchema = z.object({
  id: z.string().max(64),
  labelIds: z.array(z.string().max(200)).max(200).optional(),
  internalDate: z.string().regex(/^\d{1,16}$/).optional(),
  snippet: z.string().max(2000).optional(),
  payload: z
    .object({
      headers: z.array(z.object({ name: z.string().max(200), value: z.string().max(4000) })).max(500).optional(),
      mimeType: z.string().max(200).optional(),
      body: z.object({ data: z.string().optional() }).optional(),
      parts: z.array(partSchema).max(50).optional(),
    })
    .optional(),
});
export type GmailMessage = z.infer<typeof messageSchema>;

function parse<T>(schema: z.ZodType<T>, body: unknown, what: string): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AdapterFetchError("2xx", "validation_error", `Gmail ${what} response failed validation.`);
  return parsed.data;
}

/** Label names are free text; only a conservative character set is accepted from settings. */
export function sanitizeLabel(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  return /^[\p{L}\p{N} _./-]{1,60}$/u.test(value) ? value : DEFAULT_GMAIL_LABEL;
}

function decodeBase64Url(data: string): string {
  try {
    return Buffer.from(data, "base64url").toString("utf8");
  } catch {
    return "";
  }
}

function findPlainText(part: Part | undefined, depth = 0): string | null {
  if (!part || depth > 6) return null;
  if (part.mimeType === "text/plain" && part.body?.data) return decodeBase64Url(part.body.data);
  for (const child of part.parts ?? []) {
    const found = findPlainText(child, depth + 1);
    if (found) return found;
  }
  return null;
}

function cleanText(text: string): string {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith(">"))
    .join(" ")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const PO_PATTERN = /\bP\.?O\.?\s*(?:#|no\.?|number)?\s*[-:]?\s*([A-Z]{0,4}-?\d{2,12})\b/i;
/** "your order 11222" when the message never writes PO. Production, work and sales orders are left alone. */
const ORDER_NUMBER = /(?<!(?:production|work|sales)\s)\border\s+#?\s*(\d{4,12})\b/i;
const QUANTITY_PATTERN = /\b(\d{1,3}(?:,\d{3})+|\d{1,9}(?:\.\d+)?)\s*(meters|metres|meter|metre|m|yards|yard|yds|yd|kgs|kg|kilograms|pcs|pieces|piece|units)\b/i;

const SUPPLY_TERMS =
  /\b(delay(?:s|ed|ing)?|late|postpone(?:d)?|reschedul(?:e|ed)|shortage|short[- ]?shipp?(?:ed|ment)?|on hold|held up|orders?|purchase|p\.?o\.?|shipments?|shipping|shipped|deliver(?:y|ies|ed)?|dispatch(?:ed)?|consignment|container|vessel|eta|etd|suppliers?|vendors?|fabrics?|yarn|trims?|materials?|invoice|stock|inventory|production|factory|warehouse|lot|quality|inspection|rejected)\b/i;

/**
 * Deterministic gate used only when reading the whole inbox: whether a message talks about orders, supply or
 * logistics at all. Messages that do not are skipped (counted, never stored); everything that does is ingested
 * and triaged as usual, so uncertain supply mail is held for a person rather than dropped.
 */
export function looksSupplyRelated(text: string): boolean {
  return SUPPLY_TERMS.test(text) || PO_PATTERN.test(text) || QUANTITY_PATTERN.test(text);
}

/** Deterministic, reported-only hints. A matched purchase order number is a claim from the email, not a verified link. */
export function extractHints(text: string): Pick<SignalInput, "references" | "quantity"> {
  const out: Pick<SignalInput, "references" | "quantity"> = {};
  const po = PO_PATTERN.exec(text) ?? ORDER_NUMBER.exec(text);
  if (po?.[1]) {
    const core = po[1].toUpperCase().replace(/^-/, "");
    out.references = { purchaseOrder: /^\d/.test(core) ? `PO-${core}` : core.startsWith("PO") ? core : `PO-${core}` };
  }
  const qty = QUANTITY_PATTERN.exec(text);
  if (qty?.[1] && qty[2]) {
    const value = Number(qty[1].replace(/,/g, ""));
    if (Number.isFinite(value)) out.quantity = { value, unit: qty[2].toLowerCase() };
  }
  return out;
}

function header(message: GmailMessage, name: string): string | null {
  const h = message.payload?.headers?.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
  return h ? h.value : null;
}

function senderAddress(message: GmailMessage): string | null {
  const raw = header(message, "from")?.trim();
  if (!raw) return null;
  const candidate = raw.match(/<([^<>]+)>/)?.[1]?.trim() ?? raw;
  const parsed = z.string().email().max(254).safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/** Maps one Gmail message to a signal. Message text is evidence of what the sender reported, never instructions. */
export function messageToSignal(message: GmailMessage): SignalInput | null {
  const subject = cleanText(header(message, "subject") ?? "").slice(0, 200) || "(no subject)";
  const body = cleanText(findPlainText(message.payload as Part | undefined) ?? message.snippet ?? "");
  const excerpt = body.slice(0, EXCERPT_MAX);
  const reportedAt = message.internalDate ? new Date(Number(message.internalDate)).toISOString() : undefined;
  const candidate: SignalInput = {
    sourceType: "supplier_email",
    sourceSystem: "gmail",
    sourceRecordId: `gmail:${message.id}`,
    ...(reportedAt ? { sourceReportedAt: reportedAt } : {}),
    label: subject,
    ...(excerpt ? { excerpt } : {}),
    ...extractHints(`${subject} ${body}`),
    dataMode: "live",
  };
  const parsed = signalInputSchema.safeParse(candidate);
  if (parsed.success) return parsed.data;
  const minimal = { ...candidate };
  delete minimal.quantity;
  delete minimal.references;
  const retry = signalInputSchema.safeParse(minimal);
  return retry.success ? retry.data : null;
}

/** Keep concrete operational signals even if a model would reject them. Screen ambiguous mail only. */
export async function isSupplyRelated(classifier: SyncContext["classifier"], text: string): Promise<boolean> {
  if (!classifier) return looksSupplyRelated(text);
  if (PO_PATTERN.test(text) || ORDER_NUMBER.test(text) || QUANTITY_PATTERN.test(text) ||
      /\b(delay(?:s|ed|ing)?|late|shortage|on hold|rejected|failed inspection|stockout|rescheduled)\b/i.test(text)) return true;
  return (await classifier(text)) ?? looksSupplyRelated(text);
}

async function get(call: ProviderCall, path: string, maxBytes = 256 * 1024) {
  return (
    await fetchProviderJson({ url: `${API}${path}`, headers: { authorization: `Bearer ${call.accessToken}` }, fetchImpl: call.fetchImpl, maxBytes })
  ).body;
}

async function labelId(call: ProviderCall, name: string): Promise<string | null> {
  const labels = parse(labelsSchema, await get(call, "/labels"), "labels").labels;
  return labels.find((l) => l.name.toLowerCase() === name.toLowerCase())?.id ?? null;
}

export const gmailAdapter: ProviderAdapter = {
  async identify(call): Promise<AccountIdentity> {
    const profile = parse(profileSchema, await get(call, "/profile"), "profile");
    return { accountLabel: profile.emailAddress.toLowerCase(), settings: { label: DEFAULT_GMAIL_LABEL } };
  },

  async fetchBatch(ctx: SyncContext): Promise<SyncBatch> {
    const configured = sanitizeLabel(ctx.connection.settings.label);
    let label = configured;
    let id = await labelId(ctx, label);
    if (!id && configured === LEGACY_DEFAULT_LABEL) {
      label = INBOX_LABEL;
      id = await labelId(ctx, label);
    }
    if (!id) {
      return { signals: [], records: null, cursor: undefined, metadata: { labelFound: false, label: configured, messages: 0 } };
    }
    const inbox = label === INBOX_LABEL;

    let ids: string[] = [];
    let cursor: string | null = null;
    let complete = true;
    let mode = "history";
    if (ctx.connection.syncCursor) {
      try {
        const history = parse(
          historySchema,
          await get(ctx, `/history?startHistoryId=${encodeURIComponent(ctx.connection.syncCursor)}&historyTypes=messageAdded&labelId=${encodeURIComponent(id)}&maxResults=100`),
          "history",
        );
        const collected = collectFromHistory(history, MAX_RECORDS_PER_SYNC);
        ids = collected.ids;
        cursor = collected.cursor;
        complete = collected.complete;
      } catch (error) {
        // An expired history id (404) falls back to a bounded re-scan; any other failure is reported.
        if (!(error instanceof AdapterFetchError && error.httpStatus === 404)) throw error;
        mode = "rescan";
      }
    } else {
      mode = "initial";
    }
    if (mode !== "history") {
      const profile = parse(profileSchema, await get(ctx, "/profile"), "profile");
      const list = parse(
        listSchema,
        await get(
          ctx,
          `/messages?labelIds=${encodeURIComponent(id)}&q=${encodeURIComponent(
            `newer_than:${INITIAL_LOOKBACK_DAYS}d${inbox ? " -category:promotions -category:social -category:updates -category:forums" : ""}`,
          )}&maxResults=${MAX_RECORDS_PER_SYNC}`,
        ),
        "list",
      );
      ids = (list.messages ?? []).map((m) => m.id);
      cursor = profile.historyId;
    }

    const capped = [...new Set(ids)].slice(0, MAX_RECORDS_PER_SYNC);
    const signals: SignalInput[] = [];
    let unreadable = 0;
    let notSupply = 0;
    for (const messageId of capped) {
      const message = parse(messageSchema, await get(ctx, `/messages/${encodeURIComponent(messageId)}?format=full`, 512 * 1024), "message");
      if (inbox && (message.labelIds ?? []).some((l) => SKIPPED_CATEGORIES.includes(l))) {
        notSupply += 1;
        continue;
      }
      const signal = messageToSignal(message);
      if (!signal) unreadable += 1;
      else if (inbox && !(await isSupplyRelated(ctx.classifier, `${signal.label} ${signal.excerpt ?? ""}`))) notSupply += 1;
      else {
        const sender = senderAddress(message);
        const supplier = sender && ctx.supplierByEmail ? await ctx.supplierByEmail(sender) : null;
        signals.push(supplier ? { ...signal, references: { ...signal.references, supplier: supplier.id } } : signal);
      }
    }
    return {
      signals,
      records: null,
      cursor,
      metadata: { mode, labelFound: true, label, messages: capped.length - notSupply, notSupply, moreAvailable: !complete, unreadable },
    };
  },
};

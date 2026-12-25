import type { HttpStatusClass } from "@/lib/store/integration-types";

export const DEFAULT_MAX_BODY_BYTES = 512 * 1024;
export const DEFAULT_TIMEOUT_MS = 10_000;

export type { HttpStatusClass };

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export class AdapterFetchError extends Error {
  constructor(
    readonly httpStatusClass: HttpStatusClass | null,
    readonly errorClass: "source_unavailable" | "timeout" | "validation_error" | "authorization_denied",
    message: string,
    readonly httpStatus: number | null = null,
    /** The provider's own error code and short message, for server logs only. Never includes tokens or payloads. */
    readonly providerDetail: string | null = null,
  ) {
    super(message);
    this.name = "AdapterFetchError";
  }
}

/** Provider error code and message from a JSON error body (Zoho `code`/`message`, OAuth `error`), length-capped. */
export function providerErrorDetail(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const code = typeof b.code === "number" || typeof b.code === "string" ? String(b.code) : typeof b.error === "string" ? b.error : null;
  const message = typeof b.message === "string" ? b.message : typeof b.error_description === "string" ? b.error_description : null;
  if (code === null && message === null) return null;
  return [code, message].filter(Boolean).join(": ").replace(/[^\x20-\x7E]/g, " ").slice(0, 160);
}

function classifyStatus(status: number): HttpStatusClass {
  if (status >= 200 && status < 300) return "2xx";
  if (status >= 400 && status < 500) return "4xx";
  return "5xx";
}

/**
 * HTTPS request to a provider API. Refuses redirects and non-https URLs, caps the response size, applies a
 * timeout and maps failures to error classes. Never includes the URL query, headers or body in errors or logs.
 */
export async function fetchProviderJson(params: {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
  fetchImpl?: FetchLike;
}): Promise<{ body: unknown; status: number }> {
  let url: URL;
  try {
    url = new URL(params.url);
  } catch {
    throw new AdapterFetchError("network", "validation_error", "Invalid provider URL.");
  }
  if (url.protocol !== "https:") throw new AdapterFetchError("network", "validation_error", "Provider URL must be https.");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const doFetch = params.fetchImpl ?? fetch;
  try {
    const response = await doFetch(url, {
      method: params.method ?? "GET",
      redirect: "error",
      signal: controller.signal,
      headers: { accept: "application/json", ...params.headers },
      body: params.body,
    });
    const statusClass = classifyStatus(response.status);
    const text = await readCapped(response, params.maxBytes ?? DEFAULT_MAX_BODY_BYTES);
    if (text === null) throw new AdapterFetchError(statusClass, "validation_error", "Provider response exceeded the size limit.", response.status);
    let body: unknown = null;
    if (text !== "") {
      try {
        body = JSON.parse(text);
      } catch {
        throw new AdapterFetchError(statusClass, "validation_error", "Provider response was not JSON.", response.status);
      }
    }
    if (response.status === 401 || response.status === 403) {
      throw new AdapterFetchError(statusClass, "authorization_denied", "Provider rejected the credentials.", response.status, providerErrorDetail(body));
    }
    if (response.status === 429) throw new AdapterFetchError(statusClass, "source_unavailable", "Provider rate limit reached.", response.status, providerErrorDetail(body));
    if (!response.ok) {
      const invalidGrant = response.status === 400 && (body as { error?: unknown } | null)?.error === "invalid_grant";
      throw new AdapterFetchError(
        statusClass,
        invalidGrant ? "authorization_denied" : "source_unavailable",
        invalidGrant ? "Provider rejected the authorization grant." : `Provider returned HTTP ${response.status}.`,
        response.status,
        providerErrorDetail(body),
      );
    }
    return { body, status: response.status };
  } catch (error) {
    if (error instanceof AdapterFetchError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw new AdapterFetchError("network", "timeout", "Provider request timed out.");
    throw new AdapterFetchError("network", "source_unavailable", "Provider was unreachable.");
  } finally {
    clearTimeout(timer);
  }
}

async function readCapped(response: Response, limit: number): Promise<string | null> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) return null;
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export function formBody(values: Record<string, string>): string {
  return new URLSearchParams(values).toString();
}

# Information requests

When a disruption report cannot be verified, the platform asks its own team specific questions instead of
guessing. Requests go to the team only; nothing is sent to suppliers. Code: `src/lib/information/`. Schema:
`supabase/migrations/0013_information_requests.sql`.

## When a request is created

Two places, both after the existing deterministic steps have run:

1. **Held signal.** Triage (`triage.v1`) held the signal as `uncertain` and its text talks about a disruption
   or hedges about one (the same delay, shortage and hedge word lists triage uses), or it is a supplier email
   whose problem could not be identified (gap `relevance_unclear`). Other held signals stay held as before,
   without a question.
2. **Investigation run.** After every case run (new signal, related signal, operator re-run, answer), the gaps
   are re-evaluated against the signals and the records retrieved for this tenant.

## Gap rules: `info-gaps.v1`

| Gap | When | Asks for |
| --- | --- | --- |
| `purchase_order_missing` | No linked signal names a purchase order and none was found through a shipment | Purchase-order number |
| `purchase_order_not_found` | The referenced purchase order was not found in the records searched for this tenant | The correct number (the question names the one not found) |
| `supplier_unknown` | The purchase order is missing or not found, the sender did not uniquely match a Zoho vendor contact, and no team answer is newer than the latest report | Supplier name |
| `material_unknown` | The referenced material is not in the material master, or the order was found but no line/material could be chosen | Material code |
| `quantity_missing` | The report talks about a disruption, no signal states a quantity and no order line confirms one | Quantity and unit |
| `relevance_unclear` | A held supplier email, no records were retrieved, no team answer, and no report speaks of a disruption | What happened (free-text note); the team can also mark it **Not supply-related** |
| `delay_unconfirmed` | The latest report uses tentative wording ("possible", "may", "unconfirmed", ...) and no team answer is newer | Whether the supplier confirmed it |

At most 5 questions per request. "Not found" always means not found in the records searched for this tenant.

For Gmail messages, a unique exact sender-address match against a tenant's synced Zoho vendor contacts supplies
the supplier identity automatically. The address itself is not retained in business records. Once a message is
ingested, the normal investigation run retrieves its referenced records and re-evaluates gaps; it asks only for
facts that remain unavailable or unconfirmed.

## Wording: `info-questions.v1` (AI)

Every question has rule-written text. When `AI_PROVIDER` is `ollama` or `openai`, the model may reword the
questions for readability:

- Input: the signal's short label (max 200 characters, delimited and declared as data) and the rule questions.
  No message body, records or other tenants' data.
- Output must be strict JSON with known gap keys only; each question must be one line, end with `?`, contain
  no link, and keep the identifier it is about (for example `PO-99999`). Anything else keeps the rule text.
- One attempt within `AI_TIMEOUT_MS`. A failure never blocks the request; it is created with rule wording.
- OpenAI is only called when the organization turned AI on (Settings → AI); otherwise the rule wording is used.
- The mock provider is not a model, so it always keeps the rule wording.

The model never decides whether a request is needed, what is asked, or what the answer means.

## Lifecycle

`open` → `answered`, or `open` → `closed` (`no_longer_needed` when a later run finds nothing missing,
`superseded` when the questions changed, `dismissed` when a reviewer marked a held message not supply-related;
migration `0014`). At most one open request per case or held signal (partial unique
indexes). When a held signal gets a case, its signal-level request is closed and the case is asked instead.

## Answering

Review Queue → **Questions for your team** → **Answer**, or the question panel on the investigation page (any
signed-in role that can record review decisions). Each panel shows the message it is about (source, kind, time,
short excerpt) and the questions in plain words. On the investigation the answer form opens in place. Server
action `submitInformationAnswer`:

1. Validates the form with `informationAnswerSchema` (codes: letters, digits, dashes; positive quantities with
   a supported unit; at least one value). Rate limited with the operator limiter.
2. Saves the answer and claims the request (`open` → `answered`, conditional update). The UI confirms this save
   as soon as the durable request update completes; a second answer is refused.
3. In a Next.js `after()` task, stores the answer as a new signal through the normal ingestion pipeline: `sourceType: manual_report`,
   `sourceSystem: information-request`, `sourceRecordId: <request id>`, purchase order and material as
   references, the quantity, and a short excerpt (supplier, confirmation, note). It is evidence of what the team
   member reported, shown as **reported**, never verified.
4. For a held signal, opens its investigation as the answering member (operator open).
5. Links the answer signal to the case (`link_reason = information_answer`) and re-runs the investigation, so
   retrieval, conflicts and the shortage and delivery-risk calculations use the new references. The run
   re-evaluates the gaps and may ask a narrower follow-up question.
6. Writes `information.provided` and refreshes the review, case and Live Activity views. The user can leave the page
   while this work continues; Live Activity shows the actual persisted processing events.

### Not supply-related

For a question about a held message (no case yet), **Not supply-related** (`dismissInformationRequest`) closes
the request as `dismissed`, records a `dismiss` review decision for the signal (so it leaves the review queue)
and writes `information.closed` with `reason: dismissed`. Case questions cannot be dismissed this way.

### AI suggestions

When the message has a completed AI extraction (`docs/ai-extraction.md`; it only runs when AI is configured
and, for remote providers, the organization turned AI on), the answer form shows what the AI read:
purchase order, material, quantity and unit, delay days, each with the words it came from in the message and
who read it, marked not verified. **Fill in these details** copies them into the form fields; the person can
edit them and nothing is saved until they choose **Save answer**. No extra AI call is made, and a failed
extraction read only hides the suggestions.

## Notifications

In the app only. `GET /api/notifications` (signed-in member, `no-store`) returns the open count and the six
newest questions. The shell re-reads it when the live socket reports a recorded event, and polls every 15
seconds only while that socket is disconnected: the header bell lists the questions, the Review Queue
sidebar item shows the count, and a new question shows a pop-up notice with **Answer now**. Review,
investigation, overview and live activity pages refresh when the count changes.

## Security

- Tenant comes from the session; request ids are looked up within it. Cross-tenant answers get "not found".
- Answers are data. They pass the same validation, deduplication and triage as any signal and cannot change
  case rules, roles or calculations directly.
- Events carry counts and codes only (`docs/event-schema.md`).

## Limitations

- Notifications arrive over the workspace WebSocket. There is no email or phone notification.
- Answering a held signal opens its investigation even when `ENABLE_OPERATOR_ACTIONS` is off, because the
  answer is an explicit, signed-in team action.
- Requests are not assigned to a person or role, and have no due date or reminder.
- Nothing is sent to suppliers. Asking a supplier would be a consequential action and needs the approval flow.

import { describe, expect, it } from "vitest";
import { readableCaseText, readableReviewReason } from "./display-text";

describe("investigation display text", () => {
  it("turns stored plural placeholders into readable phrases without changing the facts", () => {
    expect(
      readableCaseText(
        "3 linked signal(s). Expected arrival 2026-10-30 (4 day(s) after the promised date, basis: reported delay). 0 conflict(s), 3 unknown(s).",
      ),
    ).toBe("3 linked signals. Expected arrival 2026-10-30 (4 days after the promised date, based on the reported delay). 0 conflicts, 3 unknowns.");
    expect(readableCaseText("Arrival 4 day(s) after promise")).toBe("Arrival 4 days after promise");
    expect(readableCaseText("Counted 2026-10-24T05:41:12.297Z, more than 24 hours ago")).toBe(
      "Counted 24 Oct 2026 05:41 UTC, more than 24 hours ago",
    );
  });

  it("turns stored review reasons into plain sentences", () => {
    expect(readableReviewReason("triage requires review")).toBe("The first check asked for a person to review this.");
    expect(readableReviewReason("delivery risk is provisional")).toBe("Delivery timing is provisional.");
    expect(readableReviewReason("3 open unknown(s)")).toBe("3 facts are still unknown.");
  });
});

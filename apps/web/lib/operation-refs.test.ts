import { isOperationRef } from "@livepeer/api-client";
import { createOperationRefs } from "@livepeer/ui";
import { describe, expect, it } from "vitest";

describe("references for actions that must happen once", () => {
  it("keeps one through failed tries and a change of mind, and starts another once it is done", () => {
    const refs = createOperationRefs();
    const first = refs.of("25");
    expect(isOperationRef(first)).toBe(true);
    expect(refs.of("50")).not.toBe(first);
    expect(refs.of("25")).toBe(first);
    refs.done("25");
    expect(refs.of("25")).not.toBe(first);
  });

  it("is never shared between pages", () => {
    expect(createOperationRefs().of("25")).not.toBe(createOperationRefs().of("25"));
  });
});

import { describe, expect, it } from "vitest";
import { contractSchema } from "./contract.js";

const validContract = {
  version: "1.0",
  run_id: "schema-test",
  target: {
    base_url: "https://example.com"
  },
  policy: {
    allowed_hosts: ["example.com"],
    max_duration_ms: 30_000,
    stop_on_failure: true,
    record_video: true,
    capture_screenshots: "on-failure"
  },
  flows: [
    {
      id: "smoke",
      steps: [
        { action: "goto", path: "/products" },
        { action: "assert_text", selector: "[data-testid='title']", contains: "Products" }
      ]
    }
  ],
  outputs: {
    json_report: true,
    junit_xml: true,
    video: true
  }
};

describe("contractSchema", () => {
  it("accepts a valid browser verification contract", () => {
    expect(contractSchema.safeParse(validContract).success).toBe(true);
  });

  it("rejects unknown actions", () => {
    const result = contractSchema.safeParse({
      ...validContract,
      flows: [{ id: "bad", steps: [{ action: "evaluate", script: "alert(1)" }] }]
    });

    expect(result.success).toBe(false);
  });

  it("rejects absolute navigation paths", () => {
    const result = contractSchema.safeParse({
      ...validContract,
      flows: [{ id: "bad", steps: [{ action: "goto", path: "https://evil.example" }] }]
    });

    expect(result.success).toBe(false);
  });

  it("limits each flow to fifty steps", () => {
    const result = contractSchema.safeParse({
      ...validContract,
      flows: [
        {
          id: "too-many",
          steps: Array.from({ length: 51 }, () => ({ action: "wait_for", selector: "main" }))
        }
      ]
    });

    expect(result.success).toBe(false);
  });
});

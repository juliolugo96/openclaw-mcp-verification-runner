import { z } from "zod";

const nonEmptyString = z.string().min(1);
const cssSelector = z.string().min(1);
const relativePath = z
  .string()
  .min(1)
  .refine((value) => value.startsWith("/"), "path must start with /")
  .refine((value) => {
    try {
      const parsed = new URL(value, "https://openclaw.local");
      return parsed.origin === "https://openclaw.local";
    } catch {
      return false;
    }
  }, "path must be relative to the target host");

const host = z.string().min(1).refine((value) => !value.includes("://"), {
  message: "allowed_hosts entries must be hostnames, not URLs"
});

const gotoStepSchema = z.strictObject({
  action: z.literal("goto"),
  path: relativePath
});

const clickStepSchema = z.strictObject({
  action: z.literal("click"),
  selector: cssSelector
});

const typeStepSchema = z.strictObject({
  action: z.literal("type"),
  selector: cssSelector,
  value: z.string()
});

const waitForStepSchema = z.strictObject({
  action: z.literal("wait_for"),
  selector: cssSelector
});

const assertVisibleStepSchema = z.strictObject({
  action: z.literal("assert_visible"),
  selector: cssSelector
});

const assertHiddenStepSchema = z.strictObject({
  action: z.literal("assert_hidden"),
  selector: cssSelector
});

const assertTextStepSchema = z.strictObject({
  action: z.literal("assert_text"),
  selector: cssSelector,
  equals: z.string().optional(),
  contains: z.string().optional()
});

const assertUrlStepSchema = z.strictObject({
  action: z.literal("assert_url"),
  path: relativePath
});

const screenshotStepSchema = z.strictObject({
  action: z.literal("screenshot"),
  name: z.string().min(1).optional()
});

const stepBaseSchema = z.discriminatedUnion("action", [
  gotoStepSchema,
  clickStepSchema,
  typeStepSchema,
  waitForStepSchema,
  assertVisibleStepSchema,
  assertHiddenStepSchema,
  assertTextStepSchema,
  assertUrlStepSchema,
  screenshotStepSchema
]);

export const stepSchema = stepBaseSchema.superRefine((step, context) => {
  if (step.action !== "assert_text") {
    return;
  }

  if (step.equals === undefined && step.contains === undefined) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "assert_text requires equals or contains"
    });
  }

  if (step.equals !== undefined && step.contains !== undefined) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "assert_text accepts either equals or contains, not both"
    });
  }
});

export const flowSchema = z.strictObject({
  id: nonEmptyString,
  description: z.string().optional(),
  steps: z.array(stepSchema).min(1).max(50)
});

export const contractSchema = z.strictObject({
  version: nonEmptyString,
  run_id: nonEmptyString,
  target: z.strictObject({
    base_url: z.string().url(),
    start_path: relativePath.optional()
  }),
  policy: z.strictObject({
    allowed_hosts: z.array(host).min(1),
    max_duration_ms: z.number().int().positive(),
    stop_on_failure: z.boolean(),
    record_video: z.boolean(),
    capture_screenshots: z.enum(["never", "on-failure", "always"])
  }),
  context: z
    .strictObject({
      branch: z.string().optional(),
      commit_sha: z.string().optional(),
      environment: z.string().optional()
    })
    .optional(),
  flows: z.array(flowSchema).min(1),
  outputs: z.strictObject({
    json_report: z.boolean(),
    junit_xml: z.boolean(),
    video: z.boolean()
  })
});

export type StepContract = z.infer<typeof stepSchema>;
export type FlowContract = z.infer<typeof flowSchema>;
export type BrowserVerificationContract = z.infer<typeof contractSchema>;

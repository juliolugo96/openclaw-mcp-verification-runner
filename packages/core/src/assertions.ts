import type { Page } from "playwright";
import type { StepContract } from "@openclaw/schema";

export interface AssertionErrorDetails {
  step: StepContract;
  expected: string;
  actual: string;
  message: string;
}

export class AssertionError extends Error {
  readonly details: AssertionErrorDetails;

  constructor(details: AssertionErrorDetails) {
    super(details.message);
    this.name = "AssertionError";
    this.details = details;
  }
}

export async function assertSelectorExists(page: Page, step: Extract<StepContract, { selector: string }>): Promise<void> {
  const count = await page.locator(step.selector).count();
  if (count === 0) {
    throw new AssertionError({
      step,
      expected: `selector ${step.selector} to exist`,
      actual: "selector not found",
      message: `Expected selector ${step.selector} to exist`
    });
  }
}

export async function assertVisible(page: Page, step: Extract<StepContract, { action: "assert_visible" }>): Promise<void> {
  const visible = await page.locator(step.selector).first().isVisible();
  if (!visible) {
    throw new AssertionError({
      step,
      expected: `selector ${step.selector} to be visible`,
      actual: "hidden or missing",
      message: `Expected selector ${step.selector} to be visible`
    });
  }
}

export async function assertHidden(page: Page, step: Extract<StepContract, { action: "assert_hidden" }>): Promise<void> {
  const locator = page.locator(step.selector).first();
  const count = await page.locator(step.selector).count();
  const visible = count > 0 ? await locator.isVisible() : false;
  if (visible) {
    throw new AssertionError({
      step,
      expected: `selector ${step.selector} to be hidden`,
      actual: "visible",
      message: `Expected selector ${step.selector} to be hidden`
    });
  }
}

export async function assertText(page: Page, step: Extract<StepContract, { action: "assert_text" }>): Promise<void> {
  const actual = (await page.locator(step.selector).first().textContent()) ?? "";
  const normalizedActual = actual.trim();

  if (step.equals !== undefined && normalizedActual !== step.equals) {
    throw new AssertionError({
      step,
      expected: step.equals,
      actual: normalizedActual,
      message: `Expected ${step.selector} text to equal ${JSON.stringify(step.equals)}`
    });
  }

  if (step.contains !== undefined && !normalizedActual.includes(step.contains)) {
    throw new AssertionError({
      step,
      expected: `text containing ${JSON.stringify(step.contains)}`,
      actual: normalizedActual,
      message: `Expected ${step.selector} text to contain ${JSON.stringify(step.contains)}`
    });
  }
}

export function assertUrl(page: Page, baseUrl: URL, step: Extract<StepContract, { action: "assert_url" }>): void {
  const current = new URL(page.url());
  const expected = new URL(step.path, baseUrl);
  if (current.origin !== expected.origin || current.pathname !== expected.pathname || current.search !== expected.search) {
    throw new AssertionError({
      step,
      expected: expected.toString(),
      actual: current.toString(),
      message: `Expected URL path to be ${step.path}`
    });
  }
}

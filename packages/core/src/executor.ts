import { mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page, type Route } from "playwright";
import type { BrowserVerificationContract, FlowContract, StepContract } from "@openclaw/schema";
import { assertHidden, assertSelectorExists, assertText, assertUrl, assertVisible } from "./assertions.js";

export type StepStatus = "passed" | "failed";
export type FlowStatus = "passed" | "failed";
export type RunStatus = "passed" | "failed";

export interface StepError {
  message: string;
  expected?: string;
  actual?: string;
}

export interface StepResult {
  index: number;
  action: StepContract["action"];
  status: StepStatus;
  duration_ms: number;
  error?: StepError;
}

export interface FlowResult {
  id: string;
  status: FlowStatus;
  duration_ms: number;
  steps: StepResult[];
}

export interface ExecutionReport {
  run_id: string;
  status: RunStatus;
  flows: FlowResult[];
  artifacts: {
    videos: string[];
    screenshots: string[];
  };
}

export interface ExecutorOptions {
  artifactsDir?: string;
  headless?: boolean;
  browserFactory?: BrowserFactory;
  logger?: (message: string) => void;
}

export type BrowserFactory = () => Promise<Browser>;

interface ExecutionState {
  contract: BrowserVerificationContract;
  baseUrl: URL;
  runArtifactsDir: string;
  artifacts: ExecutionReport["artifacts"];
  logger: (message: string) => void;
}

const DEFAULT_ARTIFACTS_DIR = "artifacts";
const DEFAULT_STEP_TIMEOUT_MS = 10_000;

export async function executeContract(
  contract: BrowserVerificationContract,
  options: ExecutorOptions = {}
): Promise<ExecutionReport> {
  const baseUrl = new URL(contract.target.base_url);
  if (!isHostAllowed(baseUrl, contract.policy.allowed_hosts)) {
    throw new Error(`Target host ${baseUrl.host} is not included in policy.allowed_hosts`);
  }

  const runArtifactsDir = path.join(options.artifactsDir ?? DEFAULT_ARTIFACTS_DIR, sanitizePathSegment(contract.run_id));
  await mkdir(runArtifactsDir, { recursive: true });

  const browserFactory = options.browserFactory ?? (() => chromium.launch({ headless: options.headless ?? true }));
  let browser: Browser | undefined;

  const run = async (): Promise<ExecutionReport> => {
    browser = await browserFactory();
    const state: ExecutionState = {
      contract,
      baseUrl,
      runArtifactsDir,
      artifacts: { videos: [], screenshots: [] },
      logger: options.logger ?? (() => undefined)
    };

    const flows: FlowResult[] = [];
    for (const flow of contract.flows) {
      const result = await executeFlow(browser, flow, state);
      flows.push(result);
      if (result.status === "failed" && contract.policy.stop_on_failure) {
        break;
      }
    }

    return {
      run_id: contract.run_id,
      status: flows.some((flow) => flow.status === "failed") ? "failed" : "passed",
      flows,
      artifacts: state.artifacts
    };
  };

  try {
    return await withTimeout(run(), contract.policy.max_duration_ms, `Run exceeded ${contract.policy.max_duration_ms}ms`);
  } finally {
    await browser?.close();
  }
}

async function executeFlow(browser: Browser, flow: FlowContract, state: ExecutionState): Promise<FlowResult> {
  const flowStart = Date.now();
  const flowId = sanitizePathSegment(flow.id);
  const flowArtifactsDir = path.join(state.runArtifactsDir, flowId);
  await mkdir(flowArtifactsDir, { recursive: true });

  const context = await createContext(browser, flowId, state);
  const page = await context.newPage();
  const steps: StepResult[] = [];

  try {
    if (state.contract.target.start_path !== undefined) {
      await page.goto(new URL(state.contract.target.start_path, state.baseUrl).toString());
    }

    for (const [stepIndex, step] of flow.steps.entries()) {
      const stepResult = await executeStep(page, step, stepIndex, flowArtifactsDir, state);
      steps.push(stepResult);
      if (stepResult.status === "failed" && state.contract.policy.stop_on_failure) {
        break;
      }
    }
  } finally {
    await persistVideo(page, flowId, context, state);
  }

  return {
    id: flow.id,
    status: steps.some((step) => step.status === "failed") ? "failed" : "passed",
    duration_ms: Date.now() - flowStart,
    steps
  };
}

async function createContext(browser: Browser, flowId: string, state: ExecutionState): Promise<BrowserContext> {
  const videoDir = path.join(state.runArtifactsDir, ".videos", flowId);
  const context = await browser.newContext({
    recordVideo: state.contract.policy.record_video && state.contract.outputs.video ? { dir: videoDir } : undefined
  });
  context.setDefaultTimeout(Math.min(DEFAULT_STEP_TIMEOUT_MS, state.contract.policy.max_duration_ms));
  await context.route("**/*", (route) => enforceAllowedHost(route, state.contract.policy.allowed_hosts));
  return context;
}

async function executeStep(
  page: Page,
  step: StepContract,
  index: number,
  flowArtifactsDir: string,
  state: ExecutionState
): Promise<StepResult> {
  const startedAt = Date.now();
  state.logger(`start flow step ${index}: ${step.action}`);

  try {
    await runStep(page, step, state.baseUrl);
    const result: StepResult = {
      index,
      action: step.action,
      status: "passed",
      duration_ms: Date.now() - startedAt
    };
    await maybeCaptureScreenshot(page, step, index, flowArtifactsDir, result.status, state);
    state.logger(`end flow step ${index}: ${step.action} passed`);
    return result;
  } catch (error) {
    const result: StepResult = {
      index,
      action: step.action,
      status: "failed",
      duration_ms: Date.now() - startedAt,
      error: normalizeError(error)
    };
    await maybeCaptureScreenshot(page, step, index, flowArtifactsDir, result.status, state);
    state.logger(`end flow step ${index}: ${step.action} failed`);
    return result;
  }
}

async function runStep(page: Page, step: StepContract, baseUrl: URL): Promise<void> {
  switch (step.action) {
    case "goto":
      await page.goto(new URL(step.path, baseUrl).toString());
      return;
    case "click":
      await assertSelectorExists(page, step);
      await page.locator(step.selector).click();
      return;
    case "type":
      await assertSelectorExists(page, step);
      await page.locator(step.selector).fill(step.value);
      return;
    case "wait_for":
      await page.locator(step.selector).waitFor({ state: "visible" });
      return;
    case "assert_visible":
      await assertVisible(page, step);
      return;
    case "assert_hidden":
      await assertHidden(page, step);
      return;
    case "assert_text":
      await assertText(page, step);
      return;
    case "assert_url":
      assertUrl(page, baseUrl, step);
      return;
    case "screenshot":
      return;
  }
}

async function maybeCaptureScreenshot(
  page: Page,
  step: StepContract,
  index: number,
  flowArtifactsDir: string,
  status: StepStatus,
  state: ExecutionState
): Promise<void> {
  const shouldCapture =
    step.action === "screenshot" ||
    state.contract.policy.capture_screenshots === "always" ||
    (state.contract.policy.capture_screenshots === "on-failure" && status === "failed");

  if (!shouldCapture) {
    return;
  }

  const name = step.action === "screenshot" && step.name !== undefined ? sanitizePathSegment(step.name) : String(index);
  const screenshotPath = path.join(flowArtifactsDir, `${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  state.artifacts.screenshots.push(screenshotPath);
}

async function persistVideo(page: Page, flowId: string, context: BrowserContext, state: ExecutionState): Promise<void> {
  const video = page.video();
  await context.close();

  if (video === null || !state.contract.policy.record_video || !state.contract.outputs.video) {
    return;
  }

  const videoPath = path.join(state.runArtifactsDir, `${flowId}.mp4`);
  const sourcePath = await video.path();
  await copyFile(sourcePath, videoPath);
  state.artifacts.videos.push(videoPath);
}

async function enforceAllowedHost(route: Route, allowedHosts: string[]): Promise<void> {
  const request = route.request();
  if (request.isNavigationRequest()) {
    const url = new URL(request.url());
    if (!isHostAllowed(url, allowedHosts)) {
      await route.abort("blockedbyclient");
      return;
    }
  }

  await route.continue();
}

function isHostAllowed(url: URL, allowedHosts: string[]): boolean {
  return allowedHosts.some((allowedHost) => allowedHost === url.hostname || allowedHost === url.host);
}

function normalizeError(error: unknown): StepError {
  if (isStructuredAssertionError(error)) {
    return {
      message: error.details.message,
      expected: error.details.expected,
      actual: error.details.actual
    };
  }

  if (error instanceof Error) {
    return { message: error.message };
  }

  return { message: String(error) };
}

function isStructuredAssertionError(error: unknown): error is { details: { message: string; expected: string; actual: string } } {
  return (
    typeof error === "object" &&
    error !== null &&
    "details" in error &&
    typeof (error as { details?: unknown }).details === "object" &&
    (error as { details?: unknown }).details !== null
  );
}

function sanitizePathSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise
      .then(resolve, reject)
      .finally(() => clearTimeout(timeout));
  });
}

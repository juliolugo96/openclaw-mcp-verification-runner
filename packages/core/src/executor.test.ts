import { mkdtemp, readFile, rm } from "node:fs/promises";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Browser, BrowserContext, Locator, Page, Route } from "playwright";
import type { BrowserVerificationContract } from "@openclaw/schema";
import { executeContract } from "./executor.js";

const createdDirs: string[] = [];

describe("executeContract", () => {
  afterAll(async () => {
    await Promise.all(createdDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it("executes a passing browser flow and writes a screenshot artifact", async () => {
    const artifactsDir = await mkdtemp(path.join(tmpdir(), "openclaw-test-"));
    createdDirs.push(artifactsDir);
    const baseUrl = "http://127.0.0.1:4173";

    const contract: BrowserVerificationContract = {
      version: "1.0",
      run_id: "executor-test",
      target: {
        base_url: baseUrl
      },
      policy: {
        allowed_hosts: ["127.0.0.1:4173"],
        max_duration_ms: 30_000,
        stop_on_failure: true,
        record_video: false,
        capture_screenshots: "never"
      },
      flows: [
        {
          id: "inline",
          steps: [
            { action: "goto", path: "/" },
            { action: "assert_visible", selector: "main" },
            { action: "assert_text", selector: "h1", equals: "OpenClaw Test App" },
            { action: "screenshot", name: "home" }
          ]
        }
      ],
      outputs: {
        json_report: true,
        junit_xml: true,
        video: false
      }
    };

    const report = await executeContract(contract, {
      artifactsDir,
      browserFactory: async () => createMockBrowser(baseUrl)
    });

    expect(report.status).toBe("passed");
    expect(report.flows[0]?.steps).toHaveLength(4);
    expect(report.artifacts.screenshots).toHaveLength(1);
    await expect(readFile(report.artifacts.screenshots[0] ?? "")).resolves.toBeInstanceOf(Buffer);
  }, 30_000);
});

function createMockBrowser(baseUrl: string): Browser {
  let currentUrl = `${baseUrl}/`;

  let locator: Partial<Locator>;
  locator = {
    count: async () => 1,
    first: () => locator as Locator,
    isVisible: async () => true,
    textContent: async () => "OpenClaw Test App",
    fill: async () => undefined,
    click: async () => undefined,
    waitFor: async () => undefined
  };

  const page = {
    goto: async (url: string) => {
      currentUrl = url;
      return null;
    },
    locator: () => locator as Locator,
    screenshot: async (options: { path?: string }) => {
      if (options.path !== undefined) {
        await writeFile(options.path, "mock image");
      }
      return Buffer.from("mock image");
    },
    video: () => null,
    url: () => currentUrl
  };

  const context = {
    setDefaultTimeout: () => undefined,
    route: async (_url: string, _handler: (route: Route) => Promise<void>) => undefined,
    newPage: async () => page as unknown as Page,
    close: async () => undefined
  };

  return {
    newContext: async () => context as unknown as BrowserContext,
    close: async () => undefined
  } as unknown as Browser;
}

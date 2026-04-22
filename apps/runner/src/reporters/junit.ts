import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ExecutionReport, StepResult } from "@openclaw/core";

export async function writeJUnitReport(report: ExecutionReport, artifactsRoot = "artifacts"): Promise<string> {
  const reportDir = path.join(artifactsRoot, sanitizePathSegment(report.run_id), "reports");
  await mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "junit.xml");
  await writeFile(reportPath, renderJUnit(report), "utf8");
  return reportPath;
}

function renderJUnit(report: ExecutionReport): string {
  const suites = report.flows.map((flow) => {
    const failures = flow.steps.filter((step) => step.status === "failed").length;
    const cases = flow.steps.map((step) => renderTestCase(flow.id, step)).join("");
    return `<testsuite name="${escapeXml(flow.id)}" tests="${flow.steps.length}" failures="${failures}" time="${seconds(
      flow.duration_ms
    )}">${cases}</testsuite>`;
  });

  const tests = report.flows.reduce((count, flow) => count + flow.steps.length, 0);
  const failures = report.flows.reduce(
    (count, flow) => count + flow.steps.filter((step) => step.status === "failed").length,
    0
  );

  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="openclaw-browser-verification" tests="${tests}" failures="${failures}">${suites.join(
    ""
  )}</testsuites>\n`;
}

function renderTestCase(flowId: string, step: StepResult): string {
  const name = `${step.index} ${step.action}`;
  const failure =
    step.status === "failed"
      ? `<failure message="${escapeXml(step.error?.message ?? "Step failed")}">${escapeXml(
          JSON.stringify(step.error ?? {})
        )}</failure>`
      : "";

  return `<testcase classname="${escapeXml(flowId)}" name="${escapeXml(name)}" time="${seconds(
    step.duration_ms
  )}">${failure}</testcase>`;
}

function seconds(durationMs: number): string {
  return (durationMs / 1000).toFixed(3);
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function sanitizePathSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

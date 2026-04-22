import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ExecutionReport } from "@openclaw/core";

export async function writeJsonReport(report: ExecutionReport, artifactsRoot = "artifacts"): Promise<string> {
  const reportDir = path.join(artifactsRoot, sanitizePathSegment(report.run_id), "reports");
  await mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "report.json");
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return reportPath;
}

function sanitizePathSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

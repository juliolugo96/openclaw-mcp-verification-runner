#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { contractSchema } from "@openclaw/schema";
import { executeContract } from "@openclaw/core";
import { writeJsonReport } from "./reporters/json.js";
import { writeJUnitReport } from "./reporters/junit.js";

async function main(): Promise<number> {
  const contractPath = process.argv[2];
  if (contractPath === undefined) {
    console.error("Usage: npx runner ./examples/checkout-smoke.json");
    return 1;
  }

  try {
    const raw = await readFile(contractPath, "utf8");
    const parsed = contractSchema.safeParse(JSON.parse(raw));

    if (!parsed.success) {
      console.error("Invalid browser verification contract:");
      console.error(parsed.error.flatten());
      return 1;
    }

    const report = await executeContract(parsed.data, {
      artifactsDir: "artifacts",
      logger: (message) => console.log(message)
    });

    const writtenReports: string[] = [];
    if (parsed.data.outputs.json_report) {
      writtenReports.push(await writeJsonReport(report));
    }
    if (parsed.data.outputs.junit_xml) {
      writtenReports.push(await writeJUnitReport(report));
    }

    console.log(`Run ${report.run_id}: ${report.status}`);
    console.log(`Flows: ${report.flows.length}`);
    console.log(`Videos: ${report.artifacts.videos.length}`);
    console.log(`Screenshots: ${report.artifacts.screenshots.length}`);
    if (writtenReports.length > 0) {
      console.log(`Reports: ${writtenReports.join(", ")}`);
    }

    return report.status === "passed" ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });

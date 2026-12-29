import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Step = {
  "continue-on-error"?: boolean | string;
  name?: string;
  uses?: string;
  run?: string;
  if?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
};
type Job = {
  "continue-on-error"?: boolean | string;
  if?: string;
  needs?: string;
  permissions?: Record<string, string>;
  steps: Step[];
  outputs?: Record<string, string>;
};
const workflow = parse(
  fs.readFileSync(
    new URL("../../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  ),
) as {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
};
const { ci, container, publish, arm64 } = workflow.jobs;
const main =
  "github.repository == 'affromero/papernook' && github.event_name == 'push' && github.ref == 'refs/heads/main'";

describe("container release permissions", () => {
  it("keeps both pull request checks read-only and discards checkout credentials", () => {
    expect(workflow.on).toEqual({
      push: { branches: ["main"] },
      pull_request: null,
    });
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(Object.keys(workflow.jobs).sort()).toEqual([
      "arm64",
      "ci",
      "container",
      "publish",
    ]);
    for (const job of [ci, container]) {
      expect(job.if).toBeUndefined();
      expect(job.permissions ?? workflow.permissions).toEqual({
        contents: "read",
      });
      expect(JSON.stringify(job.steps)).not.toMatch(
        /docker (login|push)|github\.token|secrets\./i,
      );
    }
    for (const job of Object.values(workflow.jobs)) {
      expect(job["continue-on-error"]).toBeUndefined();
      for (const step of job.steps) {
        expect(step["continue-on-error"]).toBeUndefined();
      }
    }
    expect(ci.steps.every((step) => step.if === undefined)).toBe(true);
    expect(arm64.steps.every((step) => step.if === undefined)).toBe(true);
    expect(
      container.steps.filter((step) => step.if).map((step) => step.name),
    ).toEqual([
      "Export the tested AMD64 image",
      "Upload the tested AMD64 image",
    ]);
    for (const job of [ci, container, arm64]) {
      const checkouts = job.steps.filter((step) =>
        step.uses?.startsWith("actions/checkout@"),
      );
      expect(checkouts).toHaveLength(1);
      expect(checkouts[0].with?.["persist-credentials"]).toBe(false);
    }
    expect(container.needs).toBe("ci");
    const smoke = container.steps.find(
      (step) => step.name === "Smoke-test hardened runtime",
    );
    expect(smoke?.run).toContain("docker run");
    expect(smoke?.if).toBeUndefined();
  });

  it("hands the smoke-tested image to the main publisher by artifact ID", () => {
    const upload = container.steps.find((step) =>
      step.uses?.startsWith("actions/upload-artifact@"),
    );
    const exporting = container.steps.find(
      (step) => step.name === "Export the tested AMD64 image",
    );
    expect(exporting?.if).toBe(main);
    expect(upload?.if).toBe(main);
    const smoke = container.steps.findIndex(
      (step) => step.name === "Smoke-test hardened runtime",
    );
    expect(
      container.steps.findIndex((step) => step === exporting),
    ).toBeGreaterThan(smoke);
    expect(
      container.steps.findIndex((step) => step === upload),
    ).toBeGreaterThan(container.steps.findIndex((step) => step === exporting));
    expect(upload?.uses).toMatch(/^actions\/upload-artifact@[a-f0-9]{40}$/);
    expect(upload?.with?.name).toContain("${{ github.run_attempt }}");
    expect(container.outputs?.artifact).toEqual(
      "${{ steps.upload.outputs.artifact-id }}",
    );
    expect(publish.needs).toBe("container");
    expect(arm64.needs).toBe("publish");
    for (const job of [publish, arm64]) {
      expect(job.if).toBe(main);
      expect(job.permissions?.packages).toBe("write");
    }
    expect(publish.steps.map((step) => step.name)).toEqual([
      "Check the image artifact ID",
      "Download the tested AMD64 image",
      "Verify the tested AMD64 image",
      "Publish the verified image to GHCR",
    ]);
    expect(publish.steps.every((step) => step.if === undefined)).toBe(true);
    expect(publish.permissions).toEqual({ packages: "write" });
    const actions = publish.steps.filter((step) => step.uses);
    expect(actions).toHaveLength(1);
    expect(actions[0].uses).toMatch(
      /^actions\/download-artifact@[a-f0-9]{40}$/,
    );
    expect(actions[0].with).toEqual({
      "artifact-ids": "${{ needs.container.outputs.artifact }}",
      "merge-multiple": true,
      path: "${{ runner.temp }}",
    });
    expect(
      publish.steps
        .filter((step) => step.env?.GH_TOKEN)
        .map((step) => step.name),
    ).toEqual(["Publish the verified image to GHCR"]);
  });
});

describe("image handoff", () => {
  const sha = "a".repeat(40);
  const image = "sha256:" + "b".repeat(64);
  const archive = Buffer.from("the tested image");
  const digest = createHash("sha256").update(archive).digest("hex");

  it("refuses missing and ambiguous IDs before downloading an artifact", () => {
    const check = publish.steps.find(
      (step) => step.name === "Check the image artifact ID",
    );
    if (!check?.run) throw Error("Missing artifact check");
    for (const id of ["", "0", "11,22", "22 11", "22\n", "239"]) {
      const attempt = spawnSync("bash", ["-eo", "pipefail", "-c", check.run], {
        env: { NODE_ENV: "test", ARTIFACT_ID: id },
      });
      expect(attempt.status).toBe(id === "239" ? 0 : 1);
    }
  });

  it.each([
    ["valid", digest, image, "linux/amd64", sha, 0],
    ["untrusted archive", "f".repeat(64), image, "linux/amd64", sha, 1],
    ["other image", digest, "sha256:" + "c".repeat(64), "linux/amd64", sha, 1],
    ["wrong platform", digest, image, "linux/arm64", sha, 1],
    ["wrong revision", digest, image, "linux/amd64", "d".repeat(40), 1],
  ] as const)(
    "checks %s before registry login",
    (kind, expected, id, platform, revision, status) => {
      const verify = publish.steps.find(
        (step) => step.name === "Verify the tested AMD64 image",
      );
      expect(verify?.if).toBeUndefined();
      expect(verify?.run).toBeTruthy();
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), "tested-image-"));
      try {
        fs.writeFileSync(path.join(directory, "image.tar"), archive);
        const mock = [
          "docker() {",
          '  case "$1 $2" in',
          '    "load --input") test "$3" = "$RUNNER_TEMP/image.tar" && touch "$RUNNER_TEMP/loaded" ;;',
          '    "image inspect") test -f "$RUNNER_TEMP/loaded" && printf "%s\\n" "$INSPECTION" ;;',
          "    *) return 42 ;;",
          "  esac",
          "}",
        ].join("\n");
        const result = spawnSync(
          "bash",
          ["-eo", "pipefail", "-c", mock + "\n" + verify?.run],
          {
            env: {
              NODE_ENV: "test",
              PATH: process.env.PATH,
              RUNNER_TEMP: directory,
              GITHUB_SHA: sha,
              SHORT_SHA: sha.slice(0, 8),
              IMAGE_ID: image,
              TAR_SHA: expected,
              INSPECTION: [id, platform, revision].join(" "),
            },
            encoding: "utf8",
          },
        );
        expect(result.status, kind + " " + result.stderr).toBe(status);
        expect(fs.existsSync(path.join(directory, "loaded"))).toBe(
          expected === digest,
        );
      } finally {
        fs.rmSync(directory, { recursive: true, force: true });
      }
    },
  );
});

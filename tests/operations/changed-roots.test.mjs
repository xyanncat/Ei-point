import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { ROOTS, rootsForPath, matrixFor } from "../../scripts/changed-roots.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));

test("every declared root has a Dockerfile that exists", () => {
  assert.equal(ROOTS.length, 7, "seven independent roots are declared");
  for (const entry of ROOTS) {
    assert.ok(existsSync(resolve(repo, entry.dockerfile)), `${entry.dockerfile} must exist`);
    assert.ok(entry.image.startsWith("ei-point-"), `${entry.image} must be a distinct image tag`);
  }
});

test("a change inside a root rebuilds only that root", () => {
  assert.deepEqual(rootsForPath("kafka/gateway/src/index.ts"), ["kafka"]);
  assert.deepEqual(rootsForPath("robin/gateway/src/main.py"), ["robin"]);
  assert.deepEqual(rootsForPath("website/dashboard/app/page.tsx"), ["website"]);
  assert.deepEqual(rootsForPath("cyrene/gateway/src/tts.ts"), ["cyrene"]);
});

test("every root is self-contained with no shared directory", () => {
  assert.equal(existsSync(resolve(repo, "shared")), false, "shared/ directory must not exist");
  assert.deepEqual(rootsForPath("website/contracts/src/index.ts"), ["website"]);
  assert.deepEqual(rootsForPath("silver-wolf/gateway/src/games/index.ts"), ["silver-wolf"]);
  assert.deepEqual(rootsForPath("cyrene/gateway/src/tts-core/index.ts"), ["cyrene"]);
  assert.deepEqual(rootsForPath("kafka/moderation/src/rules.ts"), ["kafka"]);
  assert.deepEqual(rootsForPath("cipher/gateway/src/commerce/index.ts"), ["cipher"]);
});

test("workspace-wide build inputs rebuild every root", () => {
  for (const input of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.base.json", ".dockerignore"]) {
    assert.equal(rootsForPath(input).length, 7, `${input} must rebuild every root`);
  }
});

test("documentation and test changes rebuild no image", () => {
  for (const path of [
    "docs/audits/2026-11-28-seven-root-render-plan.md",
    "tests/runtime/lightweight.test.mjs",
    "README.md",
    ".github/workflows/verify.yml",
  ]) {
    assert.deepEqual(rootsForPath(path), [], `${path} must not rebuild an image`);
  }
});

test("the image matrix carries a buildable Dockerfile for every entry", () => {
  const matrix = matrixFor(["kafka/gateway/src/index.ts", "silver-wolf/gateway/src/games/index.ts"]);
  const roots = matrix.map((entry) => entry.root);
  assert.deepEqual(roots.sort(), ["kafka", "silver-wolf"]);
  for (const entry of matrix) {
    assert.ok(existsSync(resolve(repo, entry.dockerfile)), `${entry.dockerfile} must exist`);
  }
});

test("an unrelated change produces an empty matrix rather than every root", () => {
  assert.deepEqual(matrixFor(["docs/operations.md"]), []);
});

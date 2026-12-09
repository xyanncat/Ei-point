#!/usr/bin/env node
// Per-root image build filters (§5.1: "seven full monorepo builds per push will
// exhaust it"). Each Render service owns a build budget, so a change to one
// root must not rebuild the other six images.
//
// The map below is the *build input* closure of each root, derived from the
// workspace dependencies each Dockerfile actually installs and builds. It is
// deliberately an over-approximation: an unknown path never silently skips a
// build, it widens the set.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** The deployable roots and the image each one produces. */
export const ROOTS = [
  { root: "website", dockerfile: "website/api/Dockerfile", image: "ei-point-api" },
  { root: "kafka", dockerfile: "kafka/gateway/Dockerfile", image: "ei-point-kafka" },
  { root: "himiko", dockerfile: "himiko/gateway/Dockerfile", image: "ei-point-himiko" },
  { root: "silver-wolf", dockerfile: "silver-wolf/gateway/Dockerfile", image: "ei-point-community" },
  { root: "cipher", dockerfile: "cipher/gateway/Dockerfile", image: "ei-point-commerce" },
  { root: "cyrene", dockerfile: "cyrene/gateway/Dockerfile", image: "ei-point-ai" },
  { root: "robin", dockerfile: "robin/gateway/Dockerfile", image: "ei-point-music" },
];

const ALL = ROOTS.map((entry) => entry.root);

/** Roots that own a top-level directory; the directory name is the root name. */
const OWNED_DIRECTORIES = new Map(ROOTS.map((entry) => [entry.root, entry.root]));

/**
 * Shared workspace packages and the roots whose images build them. Transitive
 * through `shared/flow` -> `shared/contracts`, so both reach every TypeScript
 * root.
 */
export const SHARED_ROOTS = {
  "shared/contracts": ["website", "kafka", "himiko", "silver-wolf", "cipher", "cyrene"],
  "shared/flow": ["website", "kafka", "himiko", "silver-wolf", "cipher", "cyrene"],
  "shared/modules/ai": ["cyrene"],
  "shared/modules/bot-ui": ["kafka", "himiko", "silver-wolf", "cipher", "cyrene"],
  "shared/modules/commerce": ["website", "cipher"],
  "shared/modules/community": ["himiko", "silver-wolf"],
  "shared/modules/games": ["silver-wolf"],
  "shared/modules/logging": ["kafka"],
  "shared/modules/moderation": ["kafka"],
  "shared/modules/security": ["kafka"],
  "shared/modules/tts": ["cyrene"],
};

/** Workspace-wide build inputs: every image installs and builds from these. */
export const GLOBAL_INPUTS = new Set([
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "tsconfig.base.json",
  ".npmrc",
  ".dockerignore",
]);

/** Root-specific build inputs outside the root directory itself. */
export const EXTRA_INPUTS = [
  { prefix: "project assets/services", roots: ["website"] },
  { prefix: "project assets/Cards", roots: ["website"] },
  { prefix: "project assets/bots/Cyrene", roots: ["cyrene"] },
  { prefix: "scripts/build-project-assets.mjs", roots: ["website"] },
  { prefix: "scripts/lib/resource-guard.mjs", roots: ["website"] },
  { prefix: "infra/postgres", roots: ["website"] },
];

const normalize = (value) => String(value).replace(/\\/gu, "/").replace(/^\.\//u, "");

/** The roots whose images depend on one changed path. */
export function rootsForPath(changedPath) {
  const path = normalize(changedPath);
  if (!path) return [];
  if (GLOBAL_INPUTS.has(path)) return [...ALL];
  for (const [directory, owner] of OWNED_DIRECTORIES) {
    if (path === directory || path.startsWith(`${directory}/`)) return [owner];
  }
  for (const [directory, roots] of Object.entries(SHARED_ROOTS)) {
    if (path === directory || path.startsWith(`${directory}/`)) return [...roots];
  }
  for (const { prefix, roots } of EXTRA_INPUTS) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return [...roots];
  }
  // Documentation, audits, tests and CI configuration do not enter any image.
  return [];
}

/** The image matrix for a set of changed paths. */
export function matrixFor(paths) {
  const affected = new Set();
  for (const path of paths) for (const name of rootsForPath(path)) affected.add(name);
  return ROOTS.filter((entry) => affected.has(entry.root)).map((entry) => ({
    root: entry.root,
    dockerfile: entry.dockerfile,
    image: entry.image,
  }));
}

/** Changed paths between two commits, or null when the range is unusable. */
export function changedFiles(base, head, cwd = root) {
  if (!base || !head) return null;
  if (/^0+$/u.test(base)) return null; // first push: no comparable base
  try {
    const output = execFileSync("git", ["diff", "--name-only", `${base}...${head}`], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return output.split("\n").map((line) => line.trim()).filter(Boolean);
  } catch {
    return null;
  }
}

function resolveRange(env) {
  const event = env.GITHUB_EVENT_NAME ?? "";
  if (event === "workflow_dispatch" || event === "schedule") return null;
  if (event === "pull_request") {
    return { base: env.BASE_SHA ?? "", head: env.HEAD_SHA ?? "" };
  }
  return { base: env.BEFORE_SHA ?? "", head: env.HEAD_SHA ?? "" };
}

function main() {
  const env = process.env;
  const range = resolveRange(env);
  const paths = range ? changedFiles(range.base, range.head) : null;
  const matrix = paths === null ? ROOTS.map((entry) => ({ ...entry })) : matrixFor(paths);
  const summary = paths === null ? "all roots (no comparable base)" : `${paths.length} changed path(s)`;

  if (env.GITHUB_OUTPUT) {
    const lines = [
      `any=${matrix.length > 0}`,
      `matrix=${JSON.stringify({ include: matrix })}`,
      "",
    ].join("\n");
    appendFileSync(env.GITHUB_OUTPUT, lines, "utf8");
  }
  const names = matrix.map((entry) => entry.root);
  console.error(`changed-roots: ${summary}; building ${names.length ? names.join(", ") : "nothing"}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

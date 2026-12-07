import { spawn } from "node:child_process";
import { access, constants, cp, mkdir, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const excluded = new Set(["node_modules", ".tools", ".git", "target", "dist", "test-results", ".artifacts", "playwright-report"]);
const tempRoot = path.dirname(root);
let copy = "";

async function writableDirectory(directory) {
  try {
    await access(directory, constants.W_OK);
    const probe = path.join(directory, `.agent-gui-write-${process.pid}`);
    await mkdir(probe);
    await rm(probe, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

async function testDirectory() {
  if (await writableDirectory(tempRoot)) {
    copy = await mkdtemp(path.join(tempRoot, ".agent-gui-e2e-"));
    return;
  }
  copy = await mkdtemp(path.join(tmpdir(), "agent-gui-e2e-"));
}

async function copyTree(source, destination) {
  await cp(source, destination, {
    recursive: true,
    filter: (entry) => !excluded.has(path.basename(entry)),
  });
}

try {
  await testDirectory();
  await copyTree(root, copy);
  await symlink(path.join(root, "node_modules"), path.join(copy, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  const cli = path.join(root, "node_modules", "@playwright", "test", "cli.js");
  const child = spawn(process.execPath, [cli, "test", ...process.argv.slice(2)], {
    cwd: copy,
    stdio: "inherit",
    env: process.env,
  });
  const code = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (exitCode, signal) => resolve(signal ? 1 : exitCode ?? 1));
  });
  for (const name of [".artifacts", "test-results"]) {
    await mkdir(path.join(copy, name), { recursive: true });
    try {
      const entries = await readdir(path.join(copy, name));
      if (entries.length === 0) continue;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      continue;
    }
    await rm(path.join(root, name), { recursive: true, force: true });
    await cp(path.join(copy, name), path.join(root, name), { recursive: true });
  }
  process.exitCode = code;
} finally {
  await rm(copy, { recursive: true, force: true });
}

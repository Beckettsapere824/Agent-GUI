import { expect, test } from "@playwright/test";

test("approval, handoff, tasks, MCP, and voice fallback work together", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page).toHaveTitle("Agent-GUI");
  await expect(page.getByText("Agent-GUI", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Voice input" })).toBeVisible();

  await page.getByRole("button", { name: "Runtime", exact: true }).click();
  await expect(page.getByRole("region", { name: "Cursor Agent attach" })).toContainText("desktop required");
  await page.getByRole("button", { name: "Scripted loop", exact: true }).click();
  const readApproval = page.getByRole("dialog", { name: "Approve tool call" });
  await expect(readApproval).toContainText("read_file");
  await readApproval.getByRole("button", { name: "Approve", exact: true }).click();
  const bashApproval = page.getByRole("dialog", { name: "Approve tool call" });
  await expect(bashApproval).toContainText("bash");
  await bashApproval.getByRole("button", { name: "Reject", exact: true }).click();
  await expect(page.getByText("Human rejected the tool call.", { exact: false }).first()).toBeVisible();

  await page.getByRole("button", { name: "Hand off", exact: true }).click();
  const handoff = page.getByRole("dialog", { name: "Approve handoff" });
  await expect(handoff).toBeVisible();
  await handoff.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText(/owns · Reviewer/).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Handoff ownership" })).toContainText("Reviewer");

  await page.getByRole("button", { name: "Harness", exact: true }).click();
  await expect(page.getByText("feature_list.json + progress.md")).toBeVisible();
  await page.getByRole("button", { name: "Add feature", exact: true }).first().click();
  await page.getByLabel("Feature ID", { exact: true }).fill("E2E-1");
  await page.getByLabel("Title", { exact: true }).fill("Browser smoke feature");
  await page.getByLabel("Definition of done (one item per line)").fill("The feature saves and reloads.");
  await page.locator("form").getByRole("button", { name: "Add feature", exact: true }).click();
  await expect(page.getByText("Browser smoke feature")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Harness", exact: true }).click();
  await expect(page.getByText("Browser smoke feature")).toBeVisible();

  await page.getByRole("button", { name: "MCP", exact: true }).click();
  await expect(page.getByRole("region", { name: "MCP servers" })).toContainText("desktop required");
  await page.getByRole("button", { name: "Add server", exact: true }).click();
  await page.getByLabel("MCP command", { exact: true }).fill("npx");
  await page.getByLabel("MCP arguments", { exact: true }).fill("-y @modelcontextprotocol/server-filesystem .");

  await page.getByRole("button", { name: "voice", exact: true }).click();
  await expect(page.getByText(/Voice input is unavailable in this browser/)).toBeVisible();
  await page.getByRole("button", { name: "keyboard", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hold to speak" })).toHaveCount(0);

  await page.setViewportSize({ width: 720, height: 900 });
  await expect(page.getByRole("button", { name: "MCP", exact: true })).toBeVisible();
  await page.screenshot({ path: ".artifacts/agent-gui-720.png", fullPage: true });
  expect(errors).toEqual([]);
});

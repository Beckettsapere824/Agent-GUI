import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  });
});

test("scripted approval, handoff, tasks, voice fallback, and MCP stay consistent", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Agent Graph/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Voice input" })).toBeVisible();
  await page.screenshot({ path: ".artifacts/agent-gui-1440.png", fullPage: true });

  await page.getByRole("button", { name: /Runtime/ }).click();
  const runtime = page.locator("div").filter({ has: page.getByRole("region", { name: "Cursor Agent attach" }) }).last();
  await expect(page.getByRole("region", { name: "Cursor Agent attach" })).toContainText("desktop required");
  await runtime.getByRole("button", { name: "Scripted loop" }).click();
  const approval = page.getByRole("dialog", { name: "Approve tool call" });
  await expect(approval).toBeVisible();
  await expect(approval).toContainText("read_file");
  await approval.getByRole("button", { name: "Approve" }).click();
  const bashApproval = page.getByRole("dialog", { name: "Approve tool call" });
  await expect(bashApproval).toContainText("bash");
  await bashApproval.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText(/cursor connected/i)).toHaveCount(0);

  await page.getByRole("button", { name: /Runtime/ }).click();
  await page.getByRole("button", { name: "Hand off", exact: true }).click();
  const handoff = page.getByRole("dialog", { name: "Approve handoff" });
  await expect(handoff).toBeVisible();
  await handoff.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText(/owns · Reviewer/).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Handoff ownership" })).toContainText("Reviewer");

  await page.getByRole("button", { name: /Harness/ }).click();
  await expect(page.getByText("feature_list.json + progress.md")).toBeVisible();
  await page.getByRole("button", { name: "Add feature" }).click();
  await page.getByLabel("Feature ID").fill("E2E-1");
  await page.getByLabel("Title", { exact: true }).fill("Browser smoke feature");
  await page.getByLabel("Definition of done (one item per line)").fill("The feature saves and reloads.");
  await page.getByRole("dialog").getByRole("button", { name: "Add feature", exact: true }).click();
  await expect(page.getByRole("button", { name: /E2E-1 todo P1 Browser smoke feature/ })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Harness/ }).click();
  await expect(page.getByRole("button", { name: /E2E-1 todo P1 Browser smoke feature/ })).toBeVisible();

  await page.getByTitle("MCP (6)").click();
  await expect(page.getByRole("region", { name: "MCP servers" })).toContainText("desktop required");
  await page.getByRole("button", { name: "Add Filesystem" }).click();
  await expect(page.getByLabel("MCP server name")).toHaveValue("Filesystem");

  await page.getByRole("button", { name: "voice", exact: true }).click();
  await expect(page.getByText(/Voice input is unavailable in this browser/)).toBeVisible();
  await page.getByRole("button", { name: "keyboard", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hold to speak" })).toHaveCount(0);

  await page.setViewportSize({ width: 720, height: 900 });
  await expect(page.getByTitle("MCP (6)")).toBeVisible();
  await page.screenshot({ path: ".artifacts/agent-gui-720.png", fullPage: true });
  expect(errors).toEqual([]);
});

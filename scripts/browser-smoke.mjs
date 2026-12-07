import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--single-process", "--no-zygote", "--renderer-process-limit=1"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") console.error("browser:", message.text());
});
await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
await page.getByText("Agent-GUI", { exact: true }).first().waitFor();
await mkdir(".artifacts", { recursive: true });
await page.screenshot({ path: ".artifacts/agent-gui-1440.png", fullPage: true });
console.log(JSON.stringify({ title: await page.title(), errors, body: (await page.locator("body").innerText()).slice(0, 1200) }, null, 2));
await browser.close();

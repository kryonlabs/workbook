// Exercise the built web entry with an isolated origin and a synthetic v1 draft.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { chromium } from "../../../ziran/ziran/node_modules/playwright-core/index.mjs";

const server = createServer(async (req, res) => {
  if (!/^\/index[.\w-]+$/.test(req.url)) return res.writeHead(404).end();
  try {
    const data = await readFile("build/web" + req.url);
    res.setHeader("Content-Type", req.url.endsWith(".wasm") ? "application/wasm" :
      req.url.endsWith(".html") ? "text/html" : req.url.endsWith(".zx") ? "application/octet-stream" : "text/javascript");
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true,
    args: ["--disable-blink-features=FileSystemAccessLocal"] });
  const page = await browser.newPage();
  page.on("pageerror", e => console.error(e.stack));
  const draft = JSON.stringify({ name: "Workbook.gnumeric", sheets: [{ name: "Synthetic", cells: {
    0: { row: 0, column: 0, text: "14" }, 1: { row: 0, column: 1, text: "=A1*2" }
  } }] });
  await page.addInitScript(data => {
    if (!localStorage.getItem("kryon.workbook.v1")) localStorage.setItem("kryon.workbook.v1", data);
  }, draft);
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  for (const value of [14, 32]) {
    await page.getByText("Synthetic", { exact: true }).waitFor({ timeout: 10000 });
    const download = page.waitForEvent("download", { timeout: 8000 });
    await page.keyboard.press("Control+Shift+s");
    const file = await download;
    const xml = gunzipSync(await readFile(await file.path())).toString();
    assert.match(xml, /Synthetic/);
    assert.match(xml, /=A1\*2/);
    assert.ok(xml.includes(`>${value}<`));
    assert.doesNotMatch(xml, /<gnm:Version/);
    assert.equal(await page.evaluate(() => localStorage.getItem("kryon.workbook.v1")), draft);
    if (value === 14) {
      for (const key of ["3", "2", "Enter"]) await page.keyboard.press(key, { delay: 70 });
      await page.waitForTimeout(1200);
      await page.reload();
    }
  }
  await page.keyboard.press("Control+o");
  await page.getByText("Cancel", { exact: true }).click({ timeout: 3000 });
  await page.getByText("File", { exact: true }).click({ timeout: 3000 });
  const [exported] = await Promise.all([
    page.waitForEvent("download", { timeout: 8000 }),
    page.getByText("Export first sheet as CSV…").click({ timeout: 3000 })
  ]);
  assert.match(exported.suggestedFilename(), /\.csv$/);
  assert.equal((await readFile(await exported.path(), "utf8")).trim(), "32,64");
  await page.keyboard.press("Control+o");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 8000 }),
    page.getByText("Continue", { exact: true }).click({ timeout: 3000 })
  ]);
  await chooser.setFiles({ name: "incoming.csv", mimeType: "text/csv", buffer: Buffer.from("Sample,1234\n") });
  await page.getByText("Sample", { exact: true }).first().waitFor({ timeout: 8000 });
  await page.reload();
  await page.getByText("Sample", { exact: true }).first().waitFor({ timeout: 8000 });
  assert.equal(await page.evaluate(() => localStorage.getItem("kryon.workbook.v1")), draft);
  console.log("Browser draft, edit, restart, Gnumeric download, replacement and CSV exchange passed");
} finally {
  await browser?.close();
  server.close();
}

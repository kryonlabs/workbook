// Serve just the isolated graphical test and reload in one fresh Chromium profile.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { extname } from "node:path";
import { chromium } from "../../../../ziran/ziran/node_modules/playwright-core/index.mjs";

const types = { ".html": "text/html", ".wasm": "application/wasm", ".zx": "application/octet-stream" };
const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  if (!/^\/screen[.\w-]+$/.test(path)) return response.writeHead(404).end();
  try {
    const data = await readFile("build/web" + path);
    response.setHeader("Content-Type", types[extname(path)] ?? "text/javascript");
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true,
    args: ["--disable-blink-features=FileSystemAccessLocal"] });
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
  page.on("pageerror", error => console.error(error.message));
  await page.addInitScript(() => {
    // Capture the rendered print document before Chromium removes the frame.
    document.addEventListener("load", event => {
      const frame = event.target;
      if (frame instanceof HTMLIFrameElement) {
        frame.contentWindow.addEventListener("beforeprint", () => {
          window.printedSheet = [...frame.contentDocument.querySelectorAll("section div")]
            .map(cell => cell.textContent);
        });
      }
    }, true);
  });
  for (const stage of ["saved", "restarted"]) {
    const exchange = page.waitForEvent("console", msg => msg.text().includes("Four Gnumeric files and pivot verified"));
    const message = page.waitForEvent("console", msg => msg.text().includes(`Workbook XLSX ${stage} 642`));
    if (stage === "saved") await page.goto(`http://127.0.0.1:${server.address().port}/screen.html`);
    else await page.reload();
    console.log((await exchange).text());
    console.log((await message).text());
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `build/web-${stage}.png` });
  }
  async function openFile(name, mimeType, buffer) {
    const picker = page.waitForEvent("filechooser", { timeout: 10000 });
    await page.keyboard.press("Control+o");
    await (await picker).setFiles({ name, mimeType, buffer });
    await page.waitForTimeout(700);
  }
  async function exportFile(expected) {
    const download = page.waitForEvent("download", { timeout: 15000 });
    await page.keyboard.press("Control+s");
    const file = await download;
    assert.equal(file.suggestedFilename(), expected);
    return readFile(await file.path());
  }
  const sparse = await readFile("build/rule-with-areas.xlsx");
  await openFile("rule-with-areas.xlsx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sparse);
  const roundTrip = await exportFile("rule-with-areas - copy.xlsx");
  assert.ok(roundTrip.equals(sparse), "Sparse workbook changed on export");
  console.log("Chromium opened 50,000 conditional ranges and preserved the source bytes");
  await openFile("incoming.gnumeric", "application/x-gnumeric", await readFile("build/incoming.gnumeric"));
  for (const key of ["3", "2", "Enter"]) await page.keyboard.press(key, { delay: 70 });
  const xml = gunzipSync(await exportFile("incoming - copy.gnumeric")).toString("utf8");
  for (const value of ["32", "=A1*2", "hello"]) assert.ok(xml.includes(`>${value}</gnm:Cell>`));
  assert.doesNotMatch(xml, /gnm:Version|ziran-lang\.org\/spreadsheet\//);
  console.log("Chromium file chooser, edit and exported Gnumeric file passed");
  await page.keyboard.press("Control+p");
  await page.waitForFunction(() => window.printedSheet, undefined, { timeout: 5000 });
  const printed = await page.evaluate(() => window.printedSheet);
  assert.ok(printed.includes("32") && printed.includes("64"), JSON.stringify(printed));
  console.log("Chromium print document contains the edit and recalculated formula");
} finally {
  await browser?.close();
  server.close();
}

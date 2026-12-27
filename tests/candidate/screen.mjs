// Serve just the isolated graphical test and reload in one fresh Chromium profile.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { chromium } from "../../../../ziran/node_modules/playwright-core/index.mjs";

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
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true });
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
  page.on("pageerror", error => console.error(error.message));
  for (const stage of ["saved", "restarted"]) {
    const legacy = page.waitForEvent("console", msg => msg.text().includes("Four legacy files and pivot verified"));
    const message = page.waitForEvent("console", msg => msg.text().includes(`Workbook XLSX ${stage} 642`));
    if (stage === "saved") await page.goto(`http://127.0.0.1:${server.address().port}/screen.html`);
    else await page.reload();
    console.log((await legacy).text());
    console.log((await message).text());
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `build/web-${stage}.png` });
  }
} finally {
  await browser?.close();
  server.close();
}

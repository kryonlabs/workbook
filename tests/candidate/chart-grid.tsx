import { sampleCharts } from "./sample-charts";
import { candidateDocument } from "../../src/candidate/document";
import { gridCharts } from "../../src/candidate/grid-charts";
import { adoptDocument } from "../../src/document";
import { createState } from "../../src/state";
import { showSheet } from "../../src/sheets";
import { WorkbookView } from "../../src/views/WorkbookView";
import "ziran/ui/popover.css";
import "../../src/workbook.css";

const book = sampleCharts();
const wb = createState({ hasText: () => false, read: () => "", write: () => false });
const fail = (message: string) => { throw new Error(message); };
const document = candidateDocument(book, fail, () => false, () => false);
gridCharts(document, book);
adoptDocument(wb, document, "charts.xlsx", false);
let sheet = 0;
while (sheet < book.sheetCount() && book.sheetName(sheet) !== "combo") sheet++;
if (sheet === book.sheetCount() || !book.chartCount(sheet)) throw new Error("Missing combo");
showSheet(wb, sheet);
const host = { frame: () => false, pickDocument: () => fail("No external file access") };
export default (
  <window title="Workbook chart acceptance" w={1200} h={900}>
    {WorkbookView({ wb, host })}
  </window>
);

import { fileLibrary } from "ziran/files/workspace";
import { openWorkbook } from "ziran/spreadsheet/workbook";

export function sampleCharts(name = "charts.xlsx") {
  const files = fileLibrary("workbook-chart-import");
  const file = files.open(name, 262144);
  const bytes: number[] = [];
  while (bytes.length < file.size()) {
    const chunk = file.read(bytes.length, Math.min(65536, file.size() - bytes.length));
    if (!chunk.length) throw new Error("Short chart fixture");
    for (const byte of chunk) bytes.push(byte);
  }
  file.close();
  files.close();
  return openWorkbook(bytes, name);
}

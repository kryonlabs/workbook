import { browserWorkbook } from "./browser-view";

export default (
  <window title="Kryon Workbook – Online Spreadsheet Editor" w={1280} h={800}>
    {browserWorkbook(false)}
  </window>
);

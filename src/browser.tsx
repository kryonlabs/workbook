import { browserWorkbook } from "./browser-view";

export default (
  <window title="Workbook – Online Spreadsheet Editor" w={1280} h={800}>
    {browserWorkbook(false)}
  </window>
);

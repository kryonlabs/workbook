import { browserWorkbook } from "./browser-view";

export default (
  <window title="Workbook" w={1280} h={800}>
    {browserWorkbook(false)}
  </window>
);

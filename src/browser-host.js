// Expose the old origin-local draft as read-only input to the ZX entry.
// Never modify or remove the original, including after a successful import.
Module.preRun = Module.preRun || [];
Module.preRun.push(() => {
  try {
    const draft = localStorage.getItem("kryon.workbook.v1");
    if (draft) FS.writeFile("/tmp/workbook-v1.json", draft);
  } catch {
    FS.writeFile("/tmp/workbook-v1.json", "");
  }
});

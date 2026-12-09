// A change makes the document differ from its file: it bumps the revision
// and schedules the autosave shortly after the last edit.

import { invalidate } from "./state";
import type { WorkbookState } from "./state";

export const AutosaveDelayMs = 500;
export const SaveRetryMs = 2000;

export function noteChange(wb: WorkbookState): void {
  wb.saving.dirty = true;
  wb.saving.retryAt = Date.now() + AutosaveDelayMs;
  wb.revision += 1;
  invalidate(wb);
}

export function retrySaveLater(wb: WorkbookState, status: string): void {
  wb.saving.dirty = true;
  wb.saving.retryAt = Date.now() + SaveRetryMs;
  wb.status = status;
  invalidate(wb);
}

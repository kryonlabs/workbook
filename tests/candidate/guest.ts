import { workbookClient } from "../../src/guest-client";

// Pass Werkzeug's actual DocumentSession broker. No global service replacement,
// so two sessions in the same process can safely use overlapping document IDs.
export function connectGuest(broker: (service: string, raw: string) => string | undefined) {
  const client = workbookClient(raw => broker("workbook-document", raw));
  return {
    open: client.guestDocument,
    pick: client.pickDocument,
    poll: client.pollPick,
    create: client.requestNewDocument,
    print: client.printDocument,
    clipboard: client.clipboard,
    notify: client.notifyHost
  };
}

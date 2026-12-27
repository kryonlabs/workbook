import { service } from "ziran";
import { workbookClient } from "./guest-client";

const client = workbookClient(service("workbook-document"));
export const guestDocument = client.guestDocument;
export const pickDocument = client.pickDocument;
export const pollPick = client.pollPick;
export const requestNewDocument = client.requestNewDocument;
export const printDocument = client.printDocument;
export const notifyHost = client.notifyHost;
export const clipboard = client.clipboard;

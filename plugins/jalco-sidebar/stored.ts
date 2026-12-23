// What is stored keeps the name of the plugin this one came from, as Pi Roam keeps data under its name: the marks, the
// tables and their stores, a browser's folds, and the socket other machines call. A new name would start each one empty.
// So Threads itself must be off while this one is on: two plugins can't serve the same names.
import { plugin } from "@earendil-works/pi-roam/v1";

export const threadsPlugin = plugin("dbachelder.threads");

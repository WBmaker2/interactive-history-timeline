import { sampleClassEvents } from "../data/sampleClassEvents";
import type { ExportPayload } from "../types";
import { buildExportPayload } from "./storage";

export function buildStarterLessonPayload(): ExportPayload {
  return buildExportPayload(sampleClassEvents);
}

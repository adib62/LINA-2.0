import { panggilVision } from "./client";
import { DesktopResponse } from "./types";

export function analyzeDesktop(): Promise<DesktopResponse> {
    return panggilVision("/vision/desktop");
}

import { registry } from "../registry";
import { VisionLook } from "./look";

export function registerVisionTools(): void {
    registry.register(VisionLook);
}

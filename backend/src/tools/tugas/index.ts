import { registry } from "../registry";
import { TugasManage } from "./manage";

export function registerTugasTools(): void {
    registry.register(TugasManage);
}

import { registerBrowserTools } from "./browser";
import { registerCalendarTools } from "./calender";
import { registerOfficeTools } from "./office";
import { registerReminderTools } from "./remainder";
import { registerSystemTools } from "./system";
import { registerTugasTools } from "./tugas";
import { registerWebTools } from "./web";
import { registerUiTools } from "./ui";
import { registerVisionTools } from "./vision";
import { registry } from "./registry";
import { Tool } from "./tool";

export function registerTools(): Tool[] {
    registerBrowserTools();
    registerCalendarTools();
    registerOfficeTools();
    registerReminderTools();
    registerSystemTools();
    registerTugasTools();
    registerWebTools();
    registerUiTools();
    registerVisionTools();

    return registry.getAll();
}

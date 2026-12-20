import { registerBrowserTools } from "./browser";
import { registerCalendarTools } from "./calender";
import { registerOfficeTools } from "./office";
import { registerReminderTools } from "./remainder";
import { registerSystemTools } from "./system";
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
    registerWebTools();
    registerUiTools();
    registerVisionTools();

    return registry.getAll();
}

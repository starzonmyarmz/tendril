import { writeFileSync } from "node:fs";
import { iconSvg } from "../src/ui/tendril.ts";

writeFileSync(new URL("../src-tauri/icons/icon.svg", import.meta.url), iconSvg());

import { registerCommands } from "../app/commands";
import { openReference } from "../reference/open";

registerCommands("reference", () => [
  { id: "reference", title: "Open the tendril.js reference", group: "Learn", keywords: "help docs functions code runtime", run: () => openReference() },
]);

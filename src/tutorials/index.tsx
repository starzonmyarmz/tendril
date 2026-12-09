import { createRoot } from "react-dom/client";
import { registerCommands } from "../app/commands";
import { Coach } from "./Coach";
import { exitTutorial, startTutorial, useRunner } from "./runner";
import { TUTORIALS } from "./tutorials";
import "./tutorials.css";

if (!document.querySelector(".coach-root")) {
  const host = document.createElement("div");
  host.className = "coach-root";
  document.body.appendChild(host);
  createRoot(host).render(<Coach />);
}

registerCommands("tutorials", () => [
  ...TUTORIALS.map((t) => ({
    id: `tutorial-${t.id}`,
    title: `Start tutorial: ${t.title}`,
    group: "Learn",
    keywords: "lesson learn tutorial",
    run: () => startTutorial(t.id, { fresh: true }),
  })),
  { id: "tutorial-exit", title: "Leave the lesson", group: "Learn", keywords: "tutorial stop exit", run: exitTutorial },
]);

export { startTutorial, useRunner };

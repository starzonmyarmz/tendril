import { useEffect, useRef } from "react";
import { GrowingTendril } from "../ui/GrowingTendril";
import { actions, setState } from "../state/store";
import { Button } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { startTutorial } from "../tutorials/runner";
import { TUTORIALS } from "../tutorials/tutorials";
import "./welcome.css";

const SEEN_KEY = "tendril.welcomed";

export function hasSeenWelcome() {
  try {
    return localStorage.getItem(SEEN_KEY) != null;
  } catch {
    return true;
  }
}

function finish(browsing: boolean) {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* empty */
  }
  setState(browsing ? { welcomeOpen: false, browsing: true } : { welcomeOpen: false });
}

function useSkipOnEscape() {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") finish(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function Welcome() {
  const first = TUTORIALS[0];
  const startRef = useRef<HTMLButtonElement>(null);
  useEffect(() => startRef.current?.focus(), []);

  useSkipOnEscape();

  function lesson() {
    finish(false);
    void startTutorial(first.id, { fresh: true });
  }

  function examples() {
    finish(true);
    requestAnimationFrame(() => document.getElementById("browse-examples")?.scrollIntoView({ block: "start" }));
  }

  function blank() {
    finish(false);
    void actions.createBlankSketch();
  }

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome-drag" data-tauri-drag-region />
      <div className="welcome-inner">
        <GrowingTendril className="welcome-icon" size={96} />
        <h1 id="welcome-title" className="welcome-title">
          Welcome to Tendril
        </h1>
        <p className="welcome-lede">
          Make art from a few rules and a random seed. Snap blocks together, turn knobs and try new seeds to explore. Every sketch is
          ordinary p5.js code you can take anywhere.
        </p>

        <ul className="welcome-ways">
          <li>
            <button ref={startRef} type="button" className="welcome-way" onClick={lesson}>
              <Icon name="learn" size={20} />
              <span className="welcome-way-title">Take the first lesson</span>
              <span className="welcome-way-note">
                {first.title}, step by step. About {first.minutes} minutes.
              </span>
            </button>
          </li>
          <li>
            <button type="button" className="welcome-way" onClick={examples}>
              <Icon name="gallery" size={20} />
              <span className="welcome-way-title">Open an example</span>
              <span className="welcome-way-note">Each one opens as a copy you can change.</span>
            </button>
          </li>
          <li>
            <button type="button" className="welcome-way" onClick={blank}>
              <Icon name="plus" size={20} />
              <span className="welcome-way-title">Start from a blank canvas</span>
              <span className="welcome-way-note">A few starter blocks and nothing else.</span>
            </button>
          </li>
        </ul>

        <Button variant="ghost" onClick={() => finish(true)}>
          Look around first
        </Button>
      </div>
    </div>
  );
}

interface WelcomeErrorProps {
  message: string;
}

export function WelcomeError({ message }: WelcomeErrorProps) {
  useSkipOnEscape();

  return (
    <div className="welcome" role="alert">
      <div className="welcome-drag" data-tauri-drag-region />
      <div className="app-error">
        <p className="app-error-title">Tendril couldn’t show the welcome screen</p>
        <p className="mono">{message}</p>
        <Button variant="primary" autoFocus onClick={() => finish(true)}>
          Skip
        </Button>
      </div>
    </div>
  );
}

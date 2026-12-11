import type { MouseEvent, ReactNode } from "react";
import { version } from "../../package.json";
import { GrowingTendril } from "../ui/GrowingTendril";
import { openUrl } from "@tauri-apps/plugin-opener";
import { inTauri } from "../lib/backend";

interface LinkProps {
  href: string;
  children: ReactNode;
}

function Link({ href, children }: LinkProps) {
  function open(e: MouseEvent) {
    if (!inTauri) return;
    e.preventDefault();
    void openUrl(href);
  }
  return (
    <a className="link" href={href} target="_blank" rel="noreferrer" onClick={open}>
      {children}
    </a>
  );
}

const SOURCES = [
  {
    name: "The Coding Train",
    url: "https://thecodingtrain.com",
    about: "Daniel Shiffman’s videos, linked from the lessons and block hints.",
  },
  {
    name: "The Nature of Code",
    url: "https://natureofcode.com",
    about: "Daniel Shiffman’s book on randomness, oscillation, fractals and more.",
  },
  {
    name: "p5.js reference",
    url: "https://p5js.org/reference/",
    about: "The Processing Foundation’s guide to every p5.js function.",
  },
];

export function About() {
  return (
    <div className="about">
      <div className="about-drag" data-tauri-drag-region />
      <header className="about-head">
        <GrowingTendril className="about-icon" size={96} />
        <h1 className="about-title">Tendril</h1>
        <p className="about-version mono">Version {version}</p>
        <p className="about-lede">An open-source desktop app for making generative art with blocks and p5.js.</p>
      </header>

      <section className="about-section" aria-labelledby="about-sources">
        <h2 id="about-sources" className="eyebrow">
          Learning resources
        </h2>
        <ul className="about-sources">
          {SOURCES.map((s) => (
            <li key={s.name}>
              <Link href={s.url}>{s.name}</Link>
              <span className="about-note">{s.about}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="about-section" aria-labelledby="about-ai">
        <h2 id="about-ai" className="eyebrow">
          Tendril and AI
        </h2>
        <p className="about-note">
          Tendril is built with AI, including its examples and lessons. It has no AI features, so what you make is yours.{" "}
          <Link href="https://github.com/starzonmyarmz/tendril#tendril-and-ai">Why Tendril has no AI features</Link>
        </p>
      </section>

      <footer className="about-foot">
        <span>© 2026 Daniel Marino</span>
        <Link href="https://github.com/starzonmyarmz/tendril/blob/main/LICENSE">MIT License</Link>
        <Link href="https://github.com/starzonmyarmz/tendril">GitHub</Link>
      </footer>
    </div>
  );
}

import type { MouseEvent, ReactNode } from "react";
import { version } from "../../package.json";
import icon from "../../src-tauri/icons/128x128@2x.png";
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
    name: "p5.js",
    url: "https://p5js.org",
    about: "The creative coding library every sketch runs on, made by the Processing Foundation and its community.",
  },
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
    about: "Where every block’s Learn link points for the function it writes.",
  },
];

const TOOLS = [
  { name: "Tauri", url: "https://tauri.app" },
  { name: "React", url: "https://react.dev" },
  { name: "CodeMirror", url: "https://codemirror.net" },
  { name: "Acorn", url: "https://github.com/acornjs/acorn" },
  { name: "lil-gui", url: "https://lil-gui.georgealways.com" },
  { name: "p5.js-svg", url: "https://github.com/zenozeng/p5.js-svg" },
  { name: "FFmpeg", url: "https://ffmpeg.org" },
];

export function About() {
  return (
    <div className="about">
      <div className="about-drag" data-tauri-drag-region />
      <header className="about-head">
        <img className="about-icon" src={icon} alt="" width={96} height={96} />
        <h1 className="about-title">Tendril</h1>
        <p className="about-version mono">Version {version}</p>
        <p className="about-lede">An open-source desktop app for making generative art with blocks and p5.js.</p>
      </header>

      <section className="about-section" aria-labelledby="about-sources">
        <h2 id="about-sources" className="eyebrow">
          Built on and learning from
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

      <section className="about-section" aria-labelledby="about-tools">
        <h2 id="about-tools" className="eyebrow">
          Made with
        </h2>
        <p className="about-tools">
          {TOOLS.map((t) => (
            <Link key={t.name} href={t.url}>
              {t.name}
            </Link>
          ))}
        </p>
        <p className="about-note">Video export uses your own copy of FFmpeg.</p>
      </section>

      <section className="about-section" aria-labelledby="about-fonts">
        <h2 id="about-fonts" className="eyebrow">
          Fonts
        </h2>
        <p className="about-note">
          Instrument Sans and Instrument Serif by Instrument, and DM Mono by Colophon Foundry, under the SIL Open Font License.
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

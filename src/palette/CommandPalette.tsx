import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { allCommands, useCommandsVersion, type Command } from "../app/commands";
import { loadExamples, type ExampleInfo } from "../app/BrowseView";
import { actions, getState, useStore } from "../state/store";
import { Icon } from "../ui/Icon";
import { isComposing } from "../ui/isComposing";
import "./palette.css";

interface CommandPaletteProps {
  onClose: () => void;
}

interface Scored {
  cmd: Command;
  score: number;
}

const GROUP_ORDER = ["Sketch", "Variations", "Playback", "View", "Export", "Blocks", "Learn", "Tutorials", "Your sketches", "Gallery"];

function shortcutKeys(shortcut: string) {
  const match = /^(⇧?)(⌘|Ctrl\+)(.+)$/.exec(shortcut);
  return match ? [match[1], match[2].replace("+", ""), match[3]].filter(Boolean) : [shortcut];
}

export function CommandPalette({ onClose }: CommandPaletteProps) {
  const version = useCommandsVersion();
  const library = useStore((s) => s.library);
  const [examples, setExamples] = useState<ExampleInfo[]>([]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadExamples().then(setExamples);
  }, []);

  const commands = useMemo(() => {
    const currentId = getState().current?.id;
    const sketches: Command[] = library
      .filter((s) => s.id !== currentId)
      .map((s) => ({
        id: `open-${s.id}`,
        title: String(s.meta.title || s.id),
        group: "Your sketches",
        keywords: "open sketch",
        run: () => actions.openSketch(s.id),
      }));
    const gallery: Command[] = examples.map((ex) => ({
      id: `example-${ex.slug}`,
      title: ex.title,
      group: "Gallery",
      keywords: `example ${(ex.techniques || []).join(" ")} ${ex.description || ""}`,
      run: () => actions.openExample(ex.slug).then(() => undefined),
    }));
    return [...allCommands(), ...sketches, ...gallery];
  }, [version, library, examples]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scored: Scored[] = [];
    for (const cmd of commands) {
      const score = q ? scoreCommand(cmd, q) : 1;
      if (score > 0) scored.push({ cmd, score });
    }
    const byGroup = new Map<string, Scored[]>();
    for (const s of scored) {
      const list = byGroup.get(s.cmd.group) || [];
      list.push(s);
      byGroup.set(s.cmd.group, list);
    }
    const out = [...byGroup.entries()].map(([group, items]) => {
      if (q) items.sort((a, b) => b.score - a.score);
      return { group, items: items.map((i) => i.cmd), best: Math.max(...items.map((i) => i.score)) };
    });
    out.sort((a, b) => (q ? b.best - a.best : 0) || groupRank(a.group) - groupRank(b.group));
    return out;
  }, [commands, query]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector(".cmdk-item.is-active")?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [onClose]);

  function run(cmd: Command | undefined) {
    if (!cmd) return;
    onClose();
    Promise.resolve(cmd.run()).catch(() => undefined);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (isComposing(e.nativeEvent)) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (flat.length ? (a + 1) % flat.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (flat.length ? (a - 1 + flat.length) % flat.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(flat[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }

  let index = -1;
  const activeId = flat[active] ? `cmdk-${flat[active].id}` : undefined;

  return (
    <div className="cmdk-backdrop">
      <div ref={panelRef} className="cmdk" role="dialog" aria-modal="true" aria-label="Search actions">
        <div className="cmdk-search">
          <Icon name="search" size={16} />
          <input
            autoFocus
            className="cmdk-input"
            placeholder="Search actions, sketches and examples"
            aria-label="Search actions, sketches and examples"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={activeId}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        <div ref={listRef} id="cmdk-list" className="cmdk-list" role="listbox" aria-label="Results">
          {flat.length === 0 && <p className="cmdk-empty">Nothing matches “{query}”.</p>}
          {groups.map((g) => (
            <div key={g.group} className="cmdk-group" role="group" aria-label={g.group}>
              <div className="cmdk-group-label eyebrow" aria-hidden="true">
                {g.group}
              </div>
              {g.items.map((cmd) => {
                index++;
                const i = index;
                return (
                  <div
                    key={cmd.id}
                    id={`cmdk-${cmd.id}`}
                    role="option"
                    aria-selected={i === active}
                    className={clsx("cmdk-item", i === active && "is-active")}
                    onPointerMove={() => i !== active && setActive(i)}
                    onClick={() => run(cmd)}
                  >
                    <span className="cmdk-title">{cmd.title}</span>
                    {cmd.shortcut && (
                      <span className="cmdk-shortcut">
                        {shortcutKeys(cmd.shortcut).map((k) => (
                          <kbd key={k}>{k}</kbd>
                        ))}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="cmdk-foot" aria-hidden="true">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>↵</kbd> to run
          </span>
          <span>
            <kbd>esc</kbd> to close
          </span>
        </div>
      </div>
    </div>
  );
}

function groupRank(group: string) {
  const i = GROUP_ORDER.indexOf(group);
  return i === -1 ? GROUP_ORDER.length - 2 : i;
}

function scoreCommand(cmd: Command, q: string) {
  const title = cmd.title.toLowerCase();
  const rest = `${cmd.keywords || ""} ${cmd.group}`.toLowerCase();
  let total = 0;
  for (const word of q.split(/\s+/)) {
    const s = Math.max(scoreText(title, word, true) * 2, scoreText(rest, word, false));
    if (s === 0) return 0;
    total += s;
  }
  return total;
}

function scoreText(text: string, word: string, fuzzy: boolean) {
  if (text.startsWith(word)) return 10;
  if (new RegExp(`\\b${escapeRegExp(word)}`).test(text)) return 8;
  if (text.includes(word)) return 5;
  if (!fuzzy) return 0;
  let i = 0;
  let gaps = 0;
  for (const ch of word) {
    const next = text.indexOf(ch, i);
    if (next === -1) return 0;
    if (next !== i) gaps++;
    i = next + 1;
  }
  return word.length >= 2 ? Math.max(1, 4 - gaps * 0.5) : 0;
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

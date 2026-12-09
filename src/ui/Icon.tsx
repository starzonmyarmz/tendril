const paths: Record<string, string> = {
  sidebar: "M3.5 4.5h13v11h-13z M8 4.5v11",
  panel: "M3.5 4.5h13v11h-13z M12 4.5v11",
  play: "M7 5l8 5-8 5z",
  pause: "M7 5v10 M13 5v10",
  stepForward: "M6 5l7 5-7 5z M15 5v10",
  stepBack: "M14 5l-7 5 7 5z M5 5v10",
  restart: "M4.5 10a5.5 5.5 0 1 0 1.8-4.1 M4.5 4v3.5H8",
  shuffle: "M3.5 6.5h3l7 7h3 M3.5 13.5h3l7-7h3 M14.5 4.5l2 2-2 2 M14.5 11.5l2 2-2 2",
  plus: "M10 4.5v11 M4.5 10h11",
  close: "M5.5 5.5l9 9 M14.5 5.5l-9 9",
  search: "M8.8 13.6a4.8 4.8 0 1 0 0-9.6 4.8 4.8 0 0 0 0 9.6z M12.3 12.3l3.7 3.7",
  export: "M10 3.5v9 M6.5 7L10 3.5 13.5 7 M4.5 12.5v3.5h11v-3.5",
  focus: "M4 7.5V4h3.5 M12.5 4H16v3.5 M16 12.5V16h-3.5 M7.5 16H4v-3.5",
  more: "M5 10h.01 M10 10h.01 M15 10h.01",
  learn: "M3.5 6.5L10 3.5l6.5 3-6.5 3z M6 8v4c1.2 1 2.5 1.5 4 1.5s2.8-.5 4-1.5V8",
  gallery: "M3.5 4.5h5v5h-5z M11.5 4.5h5v5h-5z M3.5 11.5h5v5h-5z M11.5 11.5h5v5h-5z",
  sketches: "M5 4.5h10v11H5z M7.5 8h5 M7.5 11h5",
  blocks: "M4 4.5h7v4H4z M7 8.5v3 M7 11.5h9v4H7z",
  code: "M7.5 6L3.5 10l4 4 M12.5 6l4 4-4 4",
  canvas: "M4.5 4.5h11v11h-11z",
  generators: "M10 3.5l1.6 4.9h5.1l-4.1 3 1.6 4.9-4.2-3-4.2 3 1.6-4.9-4.1-3h5.1z",
  data: "M4.5 5.5c0-1.1 2.5-2 5.5-2s5.5.9 5.5 2-2.5 2-5.5 2-5.5-.9-5.5-2z M4.5 5.5v9c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2v-9 M4.5 10c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2",
  folder: "M3.5 5.5h5l1.5 1.5h6.5v8.5h-13z",
  trash: "M4.5 6h11 M8 6V4.5h4V6 M6 6l.7 9.5h6.6L14 6",
  copy: "M7 7h8.5v8.5H7z M4.5 12.5V4.5h8",
  animate: "M3.5 10c2-5 4.5-5 6.5 0s4.5 5 6.5 0",
  check: "M4.5 10.5l3.5 3.5 7.5-8",
  chevronDown: "M6 8l4 4 4-4",
  chevronRight: "M8 6l4 4-4 4",
  external: "M11 4.5h4.5V9 M15.5 4.5L9 11 M13.5 12v3.5h-9v-9H8",
  heart: "M10 15.5S4 12 4 8a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z",
  compare: "M3.5 4.5h6v11h-6z M10.5 4.5h6v11h-6z",
  mutate: "M10 3.5v3 M10 13.5v3 M3.5 10h3 M13.5 10h3 M5.4 5.4l2.1 2.1 M12.5 12.5l2.1 2.1 M5.4 14.6l2.1-2.1 M12.5 7.5l2.1-2.1",
  aspect: "M4.5 6.5h11v7h-11z",
  info: "M10 16.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M10 9v4 M10 6.8h.01",
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18 }: { name: IconName | string; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.info} />
    </svg>
  );
}

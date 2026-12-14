# Tendril design system

The app is the gallery wall; the art is the only color. Tendril should feel polished and simple, modern but timeless, and never compete with the artwork on the canvas.

Tokens live in `src/styles/tokens.css`. CSS uses them for every color, font size, font weight, radius, spacing value, shadow, duration and stacking layer. A value not covered here is a decision to make in this file first, then in `tokens.css`.

## Principles

- **The art is the only color.** Chrome is paper and ink. The only hues are the muted block category tints, code highlighting, and `--danger`.
- **Quiet by default.** Panels collapse, focus mode hides everything but the art until you point at the title bar, and controls dim while a slider drags so you watch the canvas.
- **Less but better.** Fewer controls, fewer icons, one weight of line. Power features go in the command palette, not on toolbars.
- **Platform-neutral.** One custom design on Mac, Windows and Linux, with cheap native touches where they exist (inset traffic lights, standard shortcuts per platform).

References: museum wall labels, Swiss typography, Dieter Rams, Things 3, Linear, print portfolios.

Avoid: gradients and glow, glassmorphism, neon "AI" styling, Scratch candy colors, dense toolbars, emoji.

## Color

Follow the system appearance, unless someone picks light or dark in Settings. That sets the native theme, which `prefers-color-scheme` follows, so CSS needs only the media query. Light mode is warm paper with ink text; dark mode is soft charcoal, never pure black. Every color token has a light and a dark value, except `--scrim`, which is the same in both.

Write every UI color as `oklch()`, so lightness and chroma can be compared and tuned directly. Neutrals share hue 85 (warm) with chroma under 0.015. Mix colors with `color-mix(in oklab, …)`, not `in oklch`: mixing a tint with a near-gray neutral in OKLCH interpolates the hue angle and drifts through unrelated hues (blue turns teal on its way to paper). Artwork colors inside sketches stay hex, since p5 reads them.

| Token | Use |
| --- | --- |
| `--paper` | App background, the "wall". |
| `--paper-raised` | Panels, menus, dialogs, cards. |
| `--paper-sunken` | Wells: thumbnails before their image loads, and the command to copy in the export dialog. |
| `--ink` | Primary text, selection, focus, primary buttons. |
| `--ink-2` | Secondary text and labels. |
| `--ink-3` | Tertiary text: hints, metadata, comments in code. |
| `--ink-4` | Disabled text and placeholder strokes. |
| `--hairline` | Default borders and dividers. |
| `--hairline-strong` | Borders on hover, and inputs. |
| `--wash` | Hover fill. |
| `--wash-strong` | Pressed or selected fill. |
| `--selection` | Selected text in the code panel. Stronger than `--wash-strong`, so it shows on a lit line too. |
| `--overlay` | Translucent paper over the canvas, behind a sketch’s error message. |
| `--scrim` | Backdrop behind dialogs and the command palette. |
| `--danger` | Destructive actions and errors. Text on it uses `--paper`. |
| `--code-string`, `--code-number`, `--code-call` | Syntax highlighting. Keywords use `--ink`, comments `--ink-3`. |
| `--cat-*` | Block category tints (see Blocks). |

There is no brand accent color. Selection and focus use `--ink`. If an accent is ever needed, take it from the current artwork’s palette.

## Typography

| Family | Token | Use |
| --- | --- | --- |
| Instrument Sans | `--font-ui` | All UI text. |
| Instrument Serif | `--font-title` | Sketch titles and display headings only. |
| DM Mono | `--font-mono` | Numbers, seeds, values, sizes, code. |

Code in a sentence is DM Mono too: function and variable names, keywords, values and file names. In copy, put it between backticks and render it with `CodeText`.

All three are SIL Open Font License and ship with the app. Never load them from Google Fonts.

**UI sizes:** `--text-xs` 11px (metadata, captions, and panel and section headings, which are uppercase), `--text-s` 12px (default UI and code), `--text-m` 13px (short notes and hints), `--text-l` 15px (the command palette’s search field, the choices on the welcome screen, math symbols in blocks, in labels and menus).

**Reading sizes:** text people read rather than scan is larger than the controls around it. `--text-read` 14px (card summaries, the lesson coach, block hints, dialog body text, About and welcome copy), `--text-read-l` 17px (ledes under a page title, lesson step titles). Buttons, fields, labels and menus stay on the UI sizes.

**Links to a source:** put the source beside the link in `--ink-3`, with space between them, not a dot or a dash.

**Wrapping:** `body` sets `text-wrap: pretty`, so every paragraph avoids a lone last word. Don’t set `balance` or `pretty` again on individual rules.

**Title sizes:** `--title-s` 18px (dialog headings, the sketch title in the title bar), `--title-card` 20px (lesson, example and data idea card titles), `--title-m` 30px (the page title above the examples and lessons), `--title-l` 40px (page titles on the welcome screen, in About and when the library is empty).

**Weights:** two only. `--weight-normal` 400 for everything, `--weight-strong` 600 for emphasis (headings, active labels). Instrument Serif and DM Mono are always 400; DM Mono has no 600, so code keywords stand out by color, not weight.

## Spacing

The scale is strict: `--space-1` 4px, `--space-2` 8px, `--space-3` 12px, `--space-4` 16px, `--space-5` 24px, `--space-6` 32px. Padding, margin, gap and inset values come from it, including inside dense controls.

When a value falls between steps, snap it to the nearest one. If it’s halfway, use the larger step for padding around text and the smaller step for gaps between an icon and its label.

Not spacing, so exempt: borders and hairline offsets (1–3px), and fixed component sizes such as control heights, icon sizes and panel widths. Sizes other values are measured from live in tokens: panels (`--titlebar-h`, `--sidebar-w`, `--panel-w`, `--toolbox-w`), the 28px control height (`--control-h`), pane toolbars (`--toolbar-h`) and the macOS traffic-light inset (`--traffic-lights-w`).

## Shape

- Radius: `--radius-xs` 3px (the corners of a block that sit in a C-block’s mouth), `--radius-s` 4px (chips, small buttons, number fields, the sketch title in the title bar), `--radius-m` 6px (buttons, text fields, selects, menus, block fields, toasts), `--radius-l` 10px (dialogs, panels, blocks). A nested shape is never rounder than its container. Fully round (`50%` or `999px`) only for dots, handles and avatars.
- Borders are hairlines: 1px in `--hairline` or `--hairline-strong`.

## Elevation and layers

Shadows are rare, soft, and never colored.

- `--mat-shadow`: the canvas mat, dialogs, menus and toasts.
- `--drag-shadow`: a block or item while it’s dragged.

Stacking uses named layers, lowest to highest:

| Token | Value | Use |
| --- | --- | --- |
| `--layer-popover` | 40 | Menus, the tutorial coach. |
| `--layer-context` | 50 | Context menus. |
| `--layer-dialog` | 80 | The welcome screen. |
| `--layer-palette` | 85 | The command palette. |
| `--layer-toast` | 90 | Toasts. |

Dialogs are native modal `<dialog>` elements, which the browser puts above every layer. The rest of the page is inert while one is open, so toasts move into it.

Small values (1–9) inside one component’s own stacking context stay raw.

## Motion

Small and calm: `--fast` 150ms for hover, press and small fades; `--calm` 200ms for panels, dialogs and the canvas frame changing aspect ratio. Both use `--ease` (ease-out). No bounce, no spring overshoot. Respect `prefers-reduced-motion` by dropping movement and keeping fades: entrances fade without rising, toggles and panels snap, the canvas frame resizes at once, and animated block previews hold still. With reduced motion on, animated sketches also open paused on their first frame, and animating a knob doesn’t start them; only Play does. Otherwise sketches open playing, and animating a knob starts a paused one.

## Icons

Line icons on a 20×20 viewBox with a 1.3 stroke, one weight everywhere, rendered at 18px by default (`src/ui/Icon.tsx`, paths in `src/ui/iconPaths.ts`). Prefer text to an icon when the meaning isn’t obvious; every icon-only button has a label.

## Components

Shared controls live in `src/ui/`. Use them rather than styling raw elements.

- **Button:** `default` (hairline border), `primary` (ink fill, paper text; at most one per view), `danger` (`--danger` fill, paper text, in place of `primary` when it deletes something; Cancel gets the focus, so Return can’t confirm it), `ghost` (no border until hover).
- **IconButton:** square, ghost style, `active` shows the `--wash-strong` fill.
- **Slider:** thin track in `--hairline-strong`, small round ink handle, value in mono beside it. Dragging dims the surrounding chrome.
- **NumberField:** mono value, edit by click, Enter or dragging horizontally. Left empty, it keeps the value it had.
- **Toggle** and **Segmented:** ink marks the on or selected state; no color.
- **Dialog:** `--paper-raised`, `--radius-l`, `--mat-shadow`, over `--scrim`; title in `--title-s`. Keeps focus inside and gives it back when it closes. Escape or a press outside closes it.
- **Menu** and **MenuItem:** `--paper-raised`, `--radius-m`, `--mat-shadow`. Opens with its first item focused; the arrow keys move and Escape closes. A right-click menu opens at the pointer, stays inside the window and is only as wide as its items. An item’s keyboard shortcut sits on its right in `--ink-3`. Disabled items are `--ink-4` with no hover.
- **Select:** looks like a text field with a chevron, and opens a list styled like a Menu, with the chosen item in 600. Selects in blocks are the same control at block field height, as wide as the chosen item. Fields and selects in blocks are at least `3ch` wide and grow with `field-sizing`. A choice that no longer exists, like a column that isn’t in the data, says so in the field, in `--danger`.
- **Code suggestions:** the list under the cursor in the code panel looks like a Menu, set in mono. The part of a name already typed is `--ink`, the rest `--ink-2`, and where it comes from (Tendril or p5.js) follows in `--ink-3`.
- **Code help:** pointing at a name in the code panel opens a card, styled like a Menu, that says whether Tendril or p5.js adds it and links to its reference. For Tendril’s own functions it also says what they do and why they’re there. It closes as soon as you type.
- **Sketch suggestions:** ways to simplify a sketch or make it faster. The code panel’s bar shows only how many there are; clicking the count lists them above the code. Never mark them in the code or open the list unasked.
- **Data table:** the rows a sketch draws from, under the blocks in place of the code. It’s numbered from 0, like the code, and shows values unrounded in mono, with numbers aligned right. Each column’s kind and range sit under its name in `--ink-3`. One row is always picked, filled with `--wash-strong`: the first until someone clicks another or moves with the arrow keys. Blocks show their examples for it.
- **Lesson card:** one step of a lesson: what to do, then Back and Next, which says Skip until the step is done. When the learner is partway there, what’s still missing follows the step’s text, below a hairline and in `--ink`. Names of blocks and menu choices are bold and in `--ink`, without quotes. Names of columns, variables and knobs are in `--font-mono`, also in `--ink`. The toolbox category to open pulses with an outline, and so does the block to pick once the category is open. Once it’s dragged out, they move on to the step’s next block, or stop. A knob that isn’t made yet has no block, so “New knob…” is outlined instead.
- **Library row:** a thumbnail and the sketch’s title. Everything else is in its menu, from a right-click or the ⋯ button that shows on hover. The filter above the list is there only from ten sketches up.
- **Variation thumbnail:** a solid `--ink` ring marks the one the sketch is showing, in Seeds and in History. A dashed ring outside it marks a version picked to compare.
- **Divider:** draggable hairline between panels; remembers its position.

## Canvas

The artwork sits centered with generous margins on `--paper`, like a matted print, with `--mat-shadow`. Its corners are square, because paper and canvas have square corners. Example cards are the exception to showing the whole canvas: each is a square crop of the middle, enlarged 1.6 times, so the set lines up whatever the canvas sizes. Changing the aspect ratio animates the frame at `--calm`. Right-clicking it, or the margin around it, opens a menu that can show the frame rate in the margin beside the art, never over it. Since it’s asked for, it stays in focus mode.

## Blocks

Flat, rounded blocks set in `--font-ui`, so they look like part of the app, not like Scratch. What you’d also find in the code is in `--font-mono`: numbers, code, and the names of variables, knobs and data fields. Labels and menus of phrases, like “a still image”, stay in `--font-ui`. Spacing inside blocks follows the same scale as the rest of the app.

Inside a value block, a field or nested block sits `--space-1` from every edge it touches; a text label gets `--space-2`, since text needs more room than a boxed field. Every block uses `--radius-l`, which is `--radius-m` (the fields) plus that `--space-1` inset, so a value block’s corners run parallel to its fields’, and no block is rounder than the block it sits in. Where blocks stack, the left corners that touch are square, so a stack reads as one piece. Blocks in a stack sit 3px apart, the same as the space around them in a C-block’s mouth. The inner corners of a mouth are `--radius-m`, and the block corners that meet them are `--radius-xs`. Exactly parallel curves would need 2px (`--radius-m` less the mouth’s 1px edge and 3px of space), but that reads as square, so it’s 1px rounder.

A palette knob shows its colors as one strip with a chevron, which opens the same menu of palettes as the knob panel. It’s picked as a whole: single colors are changed in the panel, so the block doesn’t look like a second place to set them. The palette block in Color looks and works the same. It’s for using a palette as it is, and a palette knob dropped on it is for changing the colors.

A block that takes a list, like “pick one of”, always has one empty slot at its end. Filling it adds another, and taking a value out closes the gap. Its numbers and colors have a frame of their own, unlike the plain fields in other blocks, because they can be dragged out by it.

A scale block ends with an example of what it does to the picked row of the data, like `-0.4 → 803.7`, in mono and `--ink-2` with no box, since it can’t be edited. When the value can’t be told without running the sketch, like a random number, there’s no example.

Each category has a dusty tint. A block’s fill is the tint mixed 13% into `--paper-raised` (20% in dark mode) and its edge 55% (60%); the toolbox dot is the tint itself.

The tints share one lightness and chroma (`--cat-l` 58%, 72% in dark mode; `--cat-c` 0.085) and sit 40° apart in hue, so no two are closer than about 0.058 in OKLab:

| Category | Token | Hue |
| --- | --- | --- |
| Color | `--cat-color` | 25 |
| Shapes | `--cat-shapes` | 65 |
| Time | `--cat-time` | 105 |
| Repeat | `--cat-repeat` | 145 |
| Data | `--cat-data` | 185 |
| Move and turn | `--cat-transform` | 225 |
| Knobs | `--cat-knobs` | 265 |
| Randomness | `--cat-random` | 305 |
| Numbers and Variables | `--cat-math` | 345 |

Canvas uses `--ink` and Code uses `--ink-3`: neutral, and told apart by lightness. A new category takes a free hue only if it stays at least 0.05 from every other tint; otherwise it shares one.

## Writing

Text people read uses American spelling (color, gray, canceled) and smart punctuation: ’ for apostrophes, “ ” and ‘ ’ for quotes, … for an ellipsis, – for ranges and — for a break in a sentence. Code uses American spelling too, but code, hex colors and identifiers stay plain ASCII.

## Enforcement

Stylelint (`.stylelintrc.json`, `npm run lint:css`) holds the CSS to these rules: no raw colors or easing curves outside `tokens.css`, logical properties only, spacing from the scale (1–3px exempt), and font sizes, font weights, radii and layers from tokens, including in the `font` shorthand. It runs on staged CSS before each commit, before each push, and in CI.

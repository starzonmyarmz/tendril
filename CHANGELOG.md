# Changelog

What changed for people using Tendril, newest first. Code-only work stays in the git history. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [SemVer](https://semver.org).

## [Unreleased]

## [1.11.0] - 2026-12-23

### Added

- ⌘R / Ctrl+R runs the open sketch again from scratch. It’s in the View menu and the command palette too, as Reload Sketch.

### Fixed

- The command palette shows its results again on Macs where it opened with only the search field.
- The card for a name in the code panel lines up the name with where it comes from, and its reference link is no longer underlined.
- On Mac, the close, minimize and zoom buttons are centered in the title bar again.

## [1.10.1] - 2026-12-22

### Changed

- 1.10.0 never came out, because its Mac version couldn’t be built. This version has everything listed under it: sketches run apart from the rest of Tendril and your files, `storeItem()` lasts only until a sketch reloads, and typing and Tab stay where they belong in the command palette.

## [1.10.0] - 2026-12-22

### Changed

- What a sketch keeps with `storeItem()` or `localStorage` now lasts only until it reloads in Tendril. Exported pages still remember it.

### Security

- Sketches run on their own, apart from the rest of Tendril. Before, code in a sketch from someone else could have read or changed files on your computer once you opened it or its picture was drawn.
- Outside your library, Tendril can now only read and write the files and folders you pick.

### Fixed

- When you type Japanese, Chinese or Korean, the Enter that confirms a word no longer runs a command in the command palette, or stops you editing a sketch’s title or a block’s text.
- Tab no longer leaves the command palette for the buttons behind it, and closing the palette puts you back where you were.

## [1.9.0] - 2026-12-21

### Added

- A new Numbers block, “x around … at angle … distance …”, gives the x or y of a spot on a circle, so circling something no longer takes a cosine, a sine and four math blocks.
- The scale block has a “stay in range” box: tick it, and numbers past either end stop at that end instead of going further.
- Right-click a value block and choose “Turn into a variable…” to move it into its own “set” block just above, with the variable left in its place. Long nested math reads as named steps.

### Changed

- The Halftone Moon example is built from named steps with the new blocks, so it’s easier to read and change.

## [1.8.0] - 2026-12-17

### Changed

- The first lesson, A rosette of circles, is shorter: it ends once the ring closes. Knobs, colors and seeds move to a new second lesson, Knobs and seeds, which picks up from that ring.
- Make it loop starts from the ring you colored in Knobs and seeds and ends once it turns seamlessly. Swinging the circles’ size moves to a new lesson, Breathing circles, which also colors them in order around the ring.
- A new lesson, Squares in squares, takes the place of Curves from straight lines, which taught little that earlier lessons hadn’t. Shrink a stack of turning squares into a spiral with scale, then blend their colors where they overlap.
- Bring your own data is now the last lesson, after the ones on knobs, loops and grids, and ends once the days fill the canvas. It no longer colors the days by their sky.
- The ten lessons sit in two rows of five when the window is wide enough.

## [1.7.0] - 2026-12-16

### Added

- Dot Grid, a new example built with blocks: a grid of dots in random sizes and palette colors. It’s the grid new sketches used to start with.
- Four new examples built with blocks: Seed Head, Knot and Sunburst, which loop, and Frost, a snowflake that grows differently for every seed.
- A new lesson, Curves from straight lines: draw a row of straight strings, each a little further along, until a curve appears between them.
- A new lesson, Ripples: size a grid of squares by how far they are from the middle, then set the rings flowing in a seamless loop.
- Four more examples built with blocks: Pivots, Halftone Moon and Crescendo, which loop, and Weave, a cloth of threads that changes with the seed.
- A new lesson, A field in the wind: turn a grid of dashes with noise until they flow in currents, then let looping noise set them swaying.

### Changed

- A new sketch starts nearly blank: a background and one circle in the middle, ready to change.

## [1.6.0] - 2026-12-15

### Added

- Undo and redo in Play, with ⌘Z and ⇧⌘Z (Ctrl+Z and Ctrl+Y). They cover knobs, seeds, mutations, versions from History, Reset all, animations and the canvas size. Edit keeps its own undo for blocks and code, and undoing never removes a version from History.
- When a sketch stops with an error, Tendril says which line it’s on, and “Show in code” takes you there.
- Right-click a sketch in the library, or click its ⋯ button, to rename, duplicate or delete it, or show its folder. It doesn’t have to be open.
- Start a new sketch with ⌘N (Ctrl+N).
- Filter your sketches by name once you have ten or more.
- Drop a knob straight onto another block, such as a palette knob on “random color from”. The knob goes into the knobs block, and its name goes where you dropped it. It works for any knob, wherever its kind of value fits.
- Hover over a block’s slot, or a variable it names, to see what it’s for, like “Number: the x coordinate of the circle’s center”. Before, every number said only “A number.”

### Changed

- Lessons point out the block to pick, not only its category: open the category and the block has the same flashing outline. Once you’ve dragged it out, the outline moves on to the next block the step needs.
- Names stand out in the lesson’s text: blocks are bold, and columns, variables and knobs look like code.
- “Pick one of” holds any number of values. Drop a value in the empty slot at the end and another slot appears. To take a value out, drag it by its edge, or select it and press Delete.
- The palette block in Color shows its colors as one strip, like the palette knob. Click it to choose a whole palette. To use your own colors, drop a palette knob on it and change them in the knob panel. Colors you’ve already set stay as they are.
- Moving a slider with the arrow keys adds one version to History for a run of quick presses, not one for each.
- Deleting a sketch moves its folder to the Trash (the Recycle Bin on Windows), so you can get it back. Before, it was gone for good. Return no longer confirms it.
- The data lesson scales the days to the canvas’s `width` and `height` instead of typing 1080, and says why: the to numbers are places on the canvas, and reading its size keeps the picture fitting when you change it.
- Data has one “for each row number n in the data” block in place of two, one with the row’s number and one without. Its code only counts the rows when something reads `n`. Sketches with the old block open with the new one.
- The data file’s name shows beside Hide data only while its table is open.
- The if block is in Numbers, beside the comparisons and “and / or” that go in it, not in Repeat.
- The round block writes p5.js’s `round()`, `ceil()` and `floor()`. Typed by hand, those are read into round blocks too, and so are `Math.round()`, `Math.ceil()` and `Math.floor()`, as before.

### Fixed

- The maze lesson no longer asks you to drag a number out of “pick one of”, which couldn’t be done.
- A line of code inside a grid or “around the center” can use the cell’s x, y, size and number, or the copy’s angle. Before, those only existed when a variable block read them, so the code stopped with an error.
- The menu between two numbers in a math block, like + or ×, is only as wide as its symbol.
- A list to pick from, like `random([0, 90])`, is read from code into “pick one of” however long it is. Only lists of exactly four were before.
- Blocks that take an angle turn by the right amount in sketches written by hand. p5.js measures angles in radians unless the code says `angleMode(DEGREES)`, so there a new “turn by 45 degrees” block turned by 45 radians. It now writes `rotate(radians(45))`. The same goes for arcs, polygons, sine and cosine, “around the center” and branching trees.
- Shortcuts keep working after you click the artwork, so Esc and F always get you out of focus mode. If your sketch handles keys itself, plain keys such as Space go to the sketch while you’re in the artwork, and shortcuts with ⌘ or Ctrl still go to Tendril.
- The title bar comes back when you point at it in focus mode.
- Type a knob’s number or the seed with only the keyboard: press Enter on it, type, and press Enter again. Emptying the field keeps the old number, where it used to become 0.
- Saving a version with ⌘S or Ctrl+S says it’s saved to History.
- History marks the version you’re on. One picked to compare has a dashed outline.
- New sketches don’t repeat a name that’s taken. Opening Flow Field twice gives you “Flow Field” and “Flow Field 2”, and a blank sketch skips to the next free number.
- Space presses the button you’ve reached with Tab. It used to play or pause the sketch instead.
- Thumbnails under Variations keep their whole border when the artwork is wide or tall. It used to disappear wherever the picture reached the edge, until you hovered over it.

## [1.5.0] - 2026-12-13

### Added

- A switch knob block, for a knob that’s on or off. Drop its name on an `if` block to choose whether part of the sketch is drawn. Knobs written as `true` or `false` in the code show up as switch knobs when the code is read into blocks.
- Keep a palette you like as the sketch’s own. In a palette knob’s ⋯ menu, “Use as default” writes its colors into the code and the blocks, so “Reset to default” goes back to them.
- Triangle and arc blocks. An arc can be open, a pie slice, or closed with a straight line.
- A blend mode block, under Color, for how shapes mix with what’s under them, such as multiply, screen or add.
- A distance block, under Numbers, for how far apart two points are. In a grid, it can make shapes smaller the farther they are from the center.
- Square root, absolute value and constrain blocks, under Numbers. Suggested sketches already used them, but the toolbox didn’t have them. They write p5.js’s `sqrt()`, `abs()` and `constrain()`, and those are read back into blocks.
- The code panel points out lines in a loop that do the same thing each time it runs, such as a `fill()` that never changes color or a size that’s always the same. Use the suggestion to move them before the loop. It’s only offered when the picture stays the same.

### Changed

- The “Bring your own data” lesson starts with a year of weather already loaded and its table open. Each step adds one idea you can see on the canvas, from stacked circles to a colored year, so there’s a reason to scale before you do it. Your own file comes last.
- In that lesson, a step you’ve started says what’s still missing, such as a block outside “for each” or a range that puts days off the canvas, and it’s only done once the picture is right.
- The palette knob block shows its colors as one strip. Click it to choose a whole palette, which the knob panel then shows too. To change single colors, use the panel, then “Use as default” to keep them in the block.
- Example pictures are all square now, and zoomed in on the middle of the artwork.
- Seeds and History say what they show, as Mutations does. A sketch with only History shows it under a heading, not as a single tab.
- To add data to a sketch, open Data in the toolbox and choose “Add data source…”. It replaces the Add data button under the blocks.
- The bar above the code is quieter: it no longer names `sketch.js` or says that clicking a line finds its block, which still works.
- The Knobs toolbox has one number knob instead of two. It starts as `count`, and if your sketch already has one, it becomes `size`, `spacing` or another common name, with a range to match.
- The web page of a new or exported sketch has comments that say what each script is for.

### Fixed

- Dialogs keep the keyboard to themselves. Tab no longer reaches the controls behind an open dialog, and closing it puts you back where you were.
- Pressing a message’s button, such as Undo, while a dialog is open no longer closes the dialog.
- CSV files separated by semicolons can use decimal commas, so `1,5` is read as 1.5. Before, it became 15. That makes `1,200` 1.2, but if the file also has numbers such as `1.5` or `1,200.50`, its commas still separate thousands and `1,200` is 1200.

## [1.4.0] - 2026-12-13

### Added

- A reference for the functions Tendril adds to your sketches, such as `osc()`, `phase()` and `chance()`: what each one does, why it’s there and an example. It’s in the Help menu and the command palette, and opens in its own window. Blocks that use one link to it.
- Point at a name in the code to see whether it comes from Tendril or p5.js, with a link to its reference. Suggestions while you type say which it is too.
- See your data while you work. In Edit, Show data opens a table of its rows under the blocks, in place of the code, with each column’s name, kind and range. The file’s name stays in the bar, and a sketch without data has Add data there instead.
- Data blocks list the columns of your data in a menu, so there’s no name to type. A new one starts on a column that suits it, and one whose column isn’t in the data says so.
- See what scaling does to your data. The scale block shows an example, such as `-0.4 → 803.7`, for the row picked in the data table. Click another row, or use the arrow keys, to see what it gives.
- Drop a column into a scale block and the range it scales from fills in with the column’s lowest and highest values. Choosing another column fills it in again, but a range you typed stays.
- Choose which code editor the code panel opens, in Settings. Before, it was the last one you used. Opening a sketch in another editor from the command palette no longer changes it.
- Choose a light or dark theme in Settings, or keep matching your computer. It’s the first setting in the list.
- `loadJSON("data.json")` works in your code, as it does in p5.js, including in a sketch you open straight from its folder.
- Turn off the daily check for updates in Settings. “Check for Updates…” in the menu still works.

### Changed

- Blocks and the example sketches now use p5.js’s own `random()` for random numbers, whole numbers and picking from a list, so what you learn here works in any p5.js sketch. Every seed still draws the same picture.
- Data blocks write p5.js code: `rows = await loadJSON("data.json")` in `setup()`, then `rows` wherever the data is used. Before, they called `data()`, which only Tendril has. Sketches that call `data()` still work, and one made of blocks changes over the next time you edit its blocks.
- The “map” block is now “scale … from … to …”, and its info explains how to flip a range. It still writes p5.js’s `map()`, and your sketches don’t change.
- The × in the canvas block and the ÷ in the remainder block are larger, so they’re easier to read.
- The canvas size in Play and in the setup block are now the same size, so changing one changes the other. Before, a size picked in Play was kept apart from the code, and the setup block’s size did nothing. Sketches with a size picked that way look the same, and the next size you choose goes into the code. A sketch that works out its size in code, such as `canvasSize(W, H)`, still has “As the sketch sets it”.
- Mutations says that its pictures are random changes to your knobs, so they don’t look like changes you made.
- The “Make it loop” lesson asks for one thing per step, and names blocks the way they look in the toolbox.
- “Show data” in the command palette opens the new table, and so does adding data to a sketch. To swap the data for another file, choose Change data… above the table.
- In the “Bring your own data” lesson, the main button after picking data is Use with this sketch. Before, it was Suggest sketches, which opens a new sketch away from the lesson.

### Deprecated

- `rand()`, `randInt()` and `pick()`. They still work, but a future version will remove them. Use p5.js’s `random(a, b)`, `floor(random(a, b))` and `random(list)`, which give the same numbers. The code panel points out the old ones and can change them for you.

### Fixed

- Thumbnails show the whole artwork when the canvas isn’t square. Before, tall ones were cut off at the bottom.
- Seed thumbnails keep up with the knobs. Before, they showed the knobs as they were when the sketch opened.
- The pictures in the sidebar update when you change a sketch’s knobs, seed or animations, not just when you open it.
- Cutting or deleting a block no longer leaves its outline behind.
- The focus ring around a picture of a seed, mutation or version is no longer cut off.
- Show data works in sketches whose data came from a CSV or TSV file. Before, it listed one long, garbled field.
- Mutations only shows when a sketch has a knob it can change. Before, a sketch with nothing but color knobs, like the start of the “Bring your own data” lesson, showed eight copies of the same picture. Mutate and Wild mutate in the command palette are also hidden when they can’t change anything.
- Every mutation is different. Before, sketches with few knobs, or just a palette, mostly got copies of the picture they already had.
- CSV files with a stray quote in a value, such as `5" pipe`, keep all their rows. Columns that share a name are all kept too, and headers can contain commas or semicolons when they’re in quotes. Files separated by `|` work as well.

## [1.3.0] - 2026-12-12

### Added

- ⌘1 switches to Play and ⌘2 to Edit (Ctrl+1 and Ctrl+2 on Windows and Linux).
- ⌘L (Ctrl+L) cleans up the blocks, and “Clean up blocks” is in the command palette. Before, it was only in the right-click menu.

### Changed

- Canvas size is above the knobs, so it stays in the same place however many knobs a sketch has.
- The canvas has square corners, like paper. Before, rounded corners hid the corners of the artwork.
- Fields and menus in blocks are never narrower than three characters, so short values are easier to click.
- Numbers and names in blocks are set in the code font, so they look the same in the blocks and in the code.
- Code mentioned in hints, suggestions, lessons and the export window, such as `circle()`, is set in the code font. The links in a block’s info line up with their sources instead of being split by a dot.

### Fixed

- The About window no longer has extra space under the copyright line.
- Links to the p5.js reference no longer put `()` after `width`, `height`, `frameCount` and `for`, which aren’t functions.

### Removed

- Presets. History, under the canvas, already keeps the last 60 versions you tried. Presets you saved stay in the sketch’s `tendril.json`, but Tendril no longer shows them.

## [1.2.0] - 2026-12-12

### Added

- The code panel suggests ways to make a sketch simpler or faster, such as a loop in place of lines that follow a pattern, or `noLoop()` when every frame is the same. Click the count above the code to see them, then use the ones you want. They come from fixed rules, not AI.

### Fixed

- A sketch with data now shows it when you open the sketch’s `index.html` in a browser. Before, the page drew without the data. Open an older sketch in Tendril once to update its folder.
- A sketch whose canvas width or height is missing or isn’t a number, such as `canvasSize(1080, P)` or `createCanvas(400)`, says so. Before, it drew nothing and didn’t say why.
- If something goes wrong on the welcome screen, it says so and you can skip it. Before, the window went blank.
- Undo and redo still work after you switch from Edit to Play, or browse examples and lessons, and come back to the same sketch.
- The undo and redo shortcuts work as soon as you switch to Edit, without clicking the blocks or the code first.
- Leaving Edit while still dragging a block puts the block back. Before, changes to the blocks after that weren’t saved and couldn’t be undone.
- Undoing while dragging a block, or the sketch’s file changing during a drag, no longer loses the block or mixes up the undo history. Undo waits until you let go.
- On a touch screen, touching a second block while dragging one no longer starts a second drag, which kept later changes from being saved.
- Pressing Delete, or the shortcuts for cut, copy and duplicate, while choosing a block from the toolbox with the keyboard no longer acts on the block selected in the sketch.
- Choosing “New variable…” on a block and typing only spaces no longer makes a variable with no name.
- With the keyboard, Tab goes from the toolbox straight to the blocks of the open category instead of through the whole sketch first, and Escape closes them and returns to the category. Screen readers also say which category is open.
- In the block examples, the knobs no longer sit against the setup block.

### Changed

- Blocks inside another block have tighter corners that follow the curve around them, and stacked blocks have a little more space between them.

## [1.1.0] - 2026-12-11

### Added

- Number knobs, and anything else that makes a number, can be dropped on a block’s color, such as “outline with”, “fill with” and “background”. The number makes a gray, from 0 (black) to 255 (white).
- If something goes wrong while Tendril shows a sketch, it says so, and you can try again or close the sketch. Before, the window went blank.

### Fixed

- A sketch whose canvas width or height isn’t a number, such as `canvasSize(1080, P)`, no longer blanks the whole window, or keeps Tendril from opening the next time.

## [1.0.0] - 2026-12-11

### Added

- The About window says how Tendril uses AI: it’s built with AI, including its examples and lessons, but has no AI features.
- Hold Option (Alt on Windows and Linux) while you drag a block to drag a copy of it. Add Shift to copy the blocks below it too.
- The code panel suggests names as you type: your knobs after `P.`, your own variables, and p5.js and Tendril functions. Press Tab or Return to use one.
- Knobs can depend on the canvas size. In blocks, drop `width` or `height` from Canvas, or a sum that uses them, on a knob’s numbers. In code, write a function, such as `x: { min: 0, max: () => width, value: () => width / 2 }`. The knob follows when you change the canvas size, unless you’ve moved it. Writing `width` without `() =>` now says how to fix it.
- A knob’s numbers can use other knobs, so one slider can stop where another one is set. In blocks, drop a knob, or a sum that uses one, on another knob’s numbers. In code, write `jitter: { min: 0, max: () => P.offset, value: 0 }`.

### Changed

- Each sketch keeps the p5.js version it was made with, so a newer p5.js in Tendril won’t change how it draws. New sketches start on the newest.
- **Breaking:** Tendril now uses p5.js 2 (2.4.0) instead of 1.11, and sketches made before this move to it. Most draw the same, but code that uses a p5.js function that’s gone needs its new name: `curveVertex()` is now `splineVertex()`, and `curve()` is `spline()`. Curves now reach their first and last points. The sketch’s own `index.html` moves to p5.js 2 the next time you edit the sketch.
- If a sketch has a function with one of p5.js’s names, such as `shape`, Tendril says to rename it.
- A knob block from 0 to 1 always takes decimals, so you can multiply by it to use part of something. Starting it at 0 or 1 used to leave only 0 and 1 to pick from.
- The About window credits the resources Tendril’s lessons and blocks draw on, and no longer lists fonts and libraries.
- Fields and menus in blocks take up less room.
- Stacked blocks have square left corners where they touch, so a stack reads as one piece.
- Dropdowns open a list styled like the rest of Tendril instead of the system menu, and the ones in blocks look like the ones in the panels.
- Right-click menus are only as wide as what they say.
- The “at start” block is now called “setup”, the name it has in p5.js code.
- When part of a sketch has no matching block, the code panel says what that means: you edit that part as text, and it still runs.
- A block’s right-click menu shows the keyboard shortcuts for Duplicate and Delete, and the canvas menu shows them for Undo and Redo. In place of Help, the block menu says where its link goes, such as Open the p5.js reference or Watch on The Coding Train.

### Fixed

- SVG exports match the canvas more closely.
- Dragging a block no longer leaves its outline behind where it started.
- Selected code is readable in dark mode.
- Animating a whole-number knob no longer rounds the loop length it offers to match, such as 2.5 seconds to 3.

## [0.2.0] - 2026-12-11

### Added
- Hide these on the block info card turns it off. Turn it back on in Settings, which is in the Tendril menu (Help on Windows and Linux) or ⌘, (Ctrl+,).

- The up and down arrow keys move the selected block, including in and out of the blocks around it.
- The up and down arrow keys change a number in a block. Hold Shift to change it ten times faster.
- Right-click the canvas, or the space around it, to show or hide the sketch’s frame rate. It’s in the command palette too.

### Changed
- Creating, renaming and deleting sketches no longer pauses the window when your library is large.
- Dragging a knob and moving over blocks stay smooth in sketches with a lot of blocks.
- Selecting and editing blocks is faster in big sketches, because Tendril redraws only the blocks that changed.
- Editing code updates only the blocks it changes, so the selected block stays selected.
- History, examples and lessons with a lot of pictures show up sooner, because Tendril only draws the ones on screen.
- Dragging a block moves only that block. Hold Shift to bring the blocks below it along.
- Lessons wait for you to click Next when you finish a step, and Back stays on the step you went back to.
- Blocks that take an angle say “degrees” instead of showing a ° sign.
- The canvas has rounded corners, dialog titles are larger, and the toolbar button for an open side panel is filled in.

### Fixed
- Dropping a block is more forgiving: anywhere over a stack works, not just near its left edge, and a value goes in the input under the pointer.
- Scrolling or zooming while you drag a block no longer drops it in the wrong place.
- Clicking a menu’s button while its menu is open closes it.
- Menus work from the keyboard: they open with the first item focused, the arrow keys, Home and End move through them, and Escape goes back to where you were.
- Right-clicking a block near the edge of the window no longer opens a menu that’s cut off.
- Tab skips the library and knobs panels while they’re hidden.
- Menu items and icon buttons you can’t use right now are dimmed and no longer light up when you point at them.
- A block drag the system interrupts puts the block back where it started, instead of dropping or deleting it.
- A block you let go of over the artwork no longer stays stuck to the pointer.
- A slider or number that’s interrupted while you drag it no longer leaves the window dimmed.
- Space presses the selected button in a dialog, instead of playing or pausing the sketch.
- Pictures of seeds, mutations and history redraw when you change the canvas size, style, data or animations, instead of showing the old version.

## [0.1.0] - 2026-12-10

### Added
- Each release has downloads for macOS (a universal `.dmg`), Windows (an installer) and Linux (an AppImage or a `.deb`).
- On macOS, install Tendril with Homebrew: `brew install --cask starzonmyarmz/tap/tendril`.
- Tendril updates itself. When a new version is out, it offers to install it and restart; choose Later and it won’t ask again until the next one. Check for Updates… in the Tendril menu (Help on Windows and Linux) or the command palette checks now.
- Tendril › About Tendril opens an About window where the tendril grows into the icon, with the version and credits for p5.js, The Coding Train, The Nature of Code and the libraries and fonts Tendril is built with.
- The first time you open Tendril, a welcome screen grows the Tendril logo, explains what it does and offers three ways in: the first lesson, an example or a blank canvas. Help › Welcome to Tendril brings it back.

### Changed
- Text you read is larger: lesson and example cards, the lesson guide, block hints, dialog descriptions and empty-state notes. Buttons, fields and menus keep their size.
- Lesson cards in the gallery lift with a shadow when you hover them, like the example artwork does.
- The app icon’s tendril is now a smooth shape that tapers from a thick stem to fine curls.

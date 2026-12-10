import { Workspace, type BlockState, type WorkspaceState } from "./engine/model";
import { stackKey } from "./positions";

/** The blocks of a stack, top to bottom. */
function stackOf(first: BlockState) {
  const out: BlockState[] = [];
  for (let b: BlockState | undefined = first; b; b = b.next?.block) out.push(b);
  return out;
}

/** What a block and the blocks inside it say, whatever their ids. */
function contentOf(block: BlockState) {
  const { next: _, ...own } = block;
  return JSON.stringify(own, (_key, value) => {
    const isBlock = typeof value?.type === "string";
    return isBlock ? { ...value, id: undefined } : value;
  });
}

/** Gives `fresh` and the blocks inside it the ids of `old` and its blocks. */
function keepBlock(fresh: BlockState, old: BlockState) {
  if (fresh.type === old.type) fresh.id = old.id;
  for (const [name, input] of Object.entries(fresh.inputs ?? {})) {
    const was = old.inputs?.[name];
    if (input.shadow && was?.shadow) keepStack(input.shadow, was.shadow);
    if (input.block && was?.block) keepStack(input.block, was.block);
  }
}

/** Pairs blocks that say the same thing in the same order, then the edited ones with what's left of their type. */
function keepStack(freshFirst: BlockState, oldFirst: BlockState) {
  const fresh = stackOf(freshFirst);
  const old = stackOf(oldFirst);
  const oldContent = old.map(contentOf);
  const taken = new Set<number>();
  const edited: BlockState[] = [];
  let from = 0;
  for (const b of fresh) {
    const i = oldContent.indexOf(contentOf(b), from);
    if (i < 0) {
      edited.push(b);
      continue;
    }
    keepBlock(b, old[i]);
    taken.add(i);
    from = i + 1;
  }
  for (const b of edited) {
    const i = old.findIndex((o, j) => o.type === b.type && !taken.has(j));
    if (i < 0) continue;
    keepBlock(b, old[i]);
    taken.add(i);
  }
}

/**
 * Gives freshly read blocks the ids of the blocks in `ws` they stand for, so loading them leaves the
 * rest as they are. Stacks are matched the way `keepPositions` does, which goes on to place them.
 */
export function keepBlocks(state: WorkspaceState, ws: Workspace): WorkspaceState {
  const old = new Map<string, BlockState[]>();
  for (const b of ws.getTopBlocks(true)) {
    const key = stackKey(b.type, b.fields);
    old.set(key, [...(old.get(key) ?? []), ws.toState(b)]);
  }
  // Read through a workspace so both sides list their fields and variables the same way.
  const reader = new Workspace();
  reader.load({ variables: ws.variables.map((name) => ({ name, id: ws.variableId(name) })) });
  reader.load(state);
  const blocks = reader.topBlocks.map((b) => {
    const fresh = reader.toState(b, true);
    const was = old.get(stackKey(b.type, b.fields))?.shift();
    if (was) keepBlock(fresh, was);
    return fresh;
  });
  return { blocks: { languageVersion: 0, blocks }, variables: reader.variables.map((name) => ({ name, id: reader.variableId(name) })) };
}

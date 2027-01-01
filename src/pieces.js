// Which piece is which. A layout can hold several pieces of one kind, so each one has its own key.

export const MAX_PIECES = 24;

/** The key of a piece. Room files may leave it out when there is only one of a kind. */
export const keyOf = p => p.key ?? p.id;

/** Give every piece its own key: bed, bed-2, bed-3. Keys that are already there stay as they are. */
export function withKeys(layout) {
  const claimed = new Set(layout.map(p => p.key).filter(Boolean));
  const used = new Set();
  return layout.map(p => {
    let key = p.key;
    if (!key || used.has(key)) {
      key = p.id;
      for (let n = 2; claimed.has(key) || used.has(key); n++) key = `${p.id}-${n}`;
    }
    used.add(key);
    return { ...p, key };
  });
}

/** What to call a copy of a named piece: "Fish tank" becomes "Fish tank 2", or the next number that is free. */
export function copyName(name, layout) {
  const base = name.replace(/ \d+$/, '');
  let n = 2;
  while (layout.some(p => p.name === `${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/** What "Start from" offers: the room's own layouts first, then the general ones it doesn't replace. */
export function startingOptions(presets, layouts = {}) {
  const options = {};
  for (const [id, saved] of Object.entries(layouts)) {
    const { name, pieces } = Array.isArray(saved) ? { pieces: saved } : saved;
    const fallback = id[0].toUpperCase() + id.slice(1).replaceAll('-', ' ');
    options[id] = { name: name ?? presets[id]?.name ?? fallback, items: pieces, layout: withKeys(pieces) };
  }
  for (const [id, preset] of Object.entries(presets)) options[id] ??= preset;
  return options;
}

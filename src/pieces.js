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

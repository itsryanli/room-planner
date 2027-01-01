// What "best" means. Weights are applied to the air speed at each probe that is present in the layout.
// `needs` is the probe that has to be in the room for the goal to be offered. A room file can add `goals` like these.
export const PRIORITIES = {
  all: { name: 'Everything', weights: { pillow: 0.35, bed: 0.25, chair: 0.4, rig: 0.3, bench: 0.12 } },
  sleep: { name: 'Sleep', needs: 'pillow', weights: { pillow: 0.6, bed: 0.4, chair: 0.06, rig: 0.03 } },
  desk: { name: 'Desk', needs: 'chair', weights: { chair: 1, pillow: 0.08, bed: 0.06, rig: 0.05 } },
  rig: { name: 'Sim rig', needs: 'rig', weights: { rig: 1, pillow: 0.08, bed: 0.06, chair: 0.1 } },
  bench: { name: 'Bench', needs: 'bench', weights: { bench: 1, pillow: 0.08, bed: 0.06, chair: 0.1 } },
};

/** Weighted mean of the speeds, m/s. Two beds count as one bed with their average, so extra pieces don't tip it. */
export function airScore(speeds, weights) {
  const totals = {};
  for (const [id, v] of Object.entries(speeds)) {
    const kind = id.split('@')[0];
    if (!weights[kind]) continue;
    const t = (totals[kind] ??= { sum: 0, n: 0 });
    t.sum += v;
    t.n++;
  }
  let sum = 0;
  let weight = 0;
  for (const [kind, t] of Object.entries(totals)) {
    sum += (weights[kind] * t.sum) / t.n;
    weight += weights[kind];
  }
  return weight ? sum / weight : 0;
}

/** How much 1 m/s is worth against a broken rule in the search. */
export const AIR_WEIGHT = 2.4;

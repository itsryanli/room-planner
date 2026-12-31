// What "best" means. Weights are applied to the air speed at each probe that is present in the layout.
export const PRIORITIES = {
  all: { name: 'Everything', weights: { pillow: 0.35, bed: 0.25, chair: 0.4, rig: 0.3, bench: 0.12 } },
  sleep: { name: 'Sleep', weights: { pillow: 0.6, bed: 0.4, chair: 0.06, rig: 0.03 } },
  desk: { name: 'Desk', weights: { chair: 1, pillow: 0.08, bed: 0.06, rig: 0.05 } },
  rig: { name: 'Sim rig', needs: 'sim-rig', weights: { rig: 1, pillow: 0.08, bed: 0.06, chair: 0.1 } },
  bench: { name: 'Bench', needs: 'bench', weights: { bench: 1, pillow: 0.08, bed: 0.06, chair: 0.1 } },
};

/** Weighted mean of the speeds, m/s. */
export function airScore(speeds, priority) {
  let sum = 0;
  let weight = 0;
  for (const [key, w] of Object.entries(PRIORITIES[priority].weights))
    if (speeds[key] !== undefined) {
      sum += w * speeds[key];
      weight += w;
    }
  return weight ? sum / weight : 0;
}

/** How much 1 m/s is worth against a broken rule in the search. */
export const AIR_WEIGHT = 2.4;

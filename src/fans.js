// The numbers of a ceiling fan: finding a listed one, reading them off a box, and what to do when some are missing.

const plain = text => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Fans that match every word typed, best first: [{ id, fan }]. Spaces, dashes and capitals don't matter. */
export function searchFans(fans, query, limit = 8) {
  const words = query.split(/\s+/).map(plain).filter(Boolean);
  if (!words.length) return [];
  const score = fan => {
    const models = (fan.models || []).map(plain);
    const about = plain(`${fan.brand || ''}${fan.name}`);
    let total = 0;
    for (const word of words) {
      if (models.includes(word)) total += 3;
      // a longer number on the box usually just adds a colour code
      else if (models.some(m => m.startsWith(word) || (m.length > 3 && word.startsWith(m)))) total += 2;
      else if (about.includes(word)) total += 1;
      else return 0;
    }
    return total;
  };
  return Object.entries(fans)
    .map(([id, fan]) => ({ id, fan, score: score(fan) }))
    .filter(r => r.score)
    .sort((a, b) => b.score - a.score || a.fan.name.localeCompare(b.fan.name))
    .slice(0, limit)
    .map(({ id, fan }) => ({ id, fan }));
}

export const SPAN_UNITS = { cm: 1, inch: 2.54 };
export const AIR_UNITS = { 'm³/min': 1, CFM: 0.0283168, 'm³/h': 1 / 60 };

/**
 * Airflow on High to assume when only the blade size is known, m³/min: 130 m/min through the circle of the blades.
 * Real fans move from less than half to nearly twice as much, so this is for comparing layouts, not for speeds.
 */
export const typicalAir = sweep => Math.round(130 * Math.PI * (sweep / 200) ** 2);

/** Problems with fan numbers typed by hand, in plain words. Only the blade size is needed. */
export function fanProblems({ sweep, airDelivery, airVelocity, blades }, size) {
  const bad = [];
  if (!(sweep >= 60 && sweep <= 220))
    bad.push('Blade size should be between 60 and 220 cm (24 to 86 inch), from tip to tip');
  else if (size && sweep > Math.min(size.width, size.length) - 30)
    bad.push('That fan is too wide for this room');
  if (airDelivery !== undefined && !(airDelivery >= 40 && airDelivery <= 450))
    bad.push('Air delivery should be between 40 and 450 m³/min (1,400 to 15,900 CFM). Check the unit');
  if (airVelocity !== undefined && !(airVelocity >= 60 && airVelocity <= 400))
    bad.push('Air velocity should be between 60 and 400 m/min. Leave it empty if you are not sure');
  if (blades !== undefined && !(Number.isInteger(blades) && blades >= 1 && blades <= 12))
    bad.push('The number of blades should be between 1 and 12');
  return bad;
}

/** A question to paste into an AI assistant. Without a model number it asks about a photo of the fan. */
export function fanQuestion(model) {
  const name = model.trim();
  const which = name
    ? `I have this ceiling fan: ${name}.`
    : 'Which brand and model is the ceiling fan in my photo?';
  return `${which} Find the maker’s data sheet or product page and tell me:
1. the blade size from tip to tip, in cm
2. the air delivery on the highest speed, with its unit
3. the air velocity in m/min, if the maker gives it
Link to the page each number comes from. If you can’t find a number, say so instead of estimating it.`;
}

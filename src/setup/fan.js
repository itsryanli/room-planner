// The fan in the setup form: pick it from the list, or type its blade size and whatever else is known.
import { AIR_UNITS, SPAN_UNITS, fanQuestion, searchFans } from '../fans.js';
import { button, choice, group, labelled, number, typed } from './fields.js';

const SHOWN = 8;
const NUMBERS = ['sweep', 'airDelivery', 'airVelocity', 'blades'];
const round = v => Math.round(v * 10) / 10;
const make = (tag, props) => Object.assign(document.createElement(tag), props);

/** @param {() => void} changed called when a fan is picked from the list */
export function fanEditor(fans, changed) {
  let model = ''; // key in fans.json. Numbers in the boxes win over it.
  const own = Object.fromEntries(NUMBERS.map(key => [key, number()]));
  const units = {
    sweep: { factors: SPAN_UNITS, select: choice(Object.keys(SPAN_UNITS)) },
    airDelivery: { factors: AIR_UNITS, select: choice(Object.keys(AIR_UNITS)) },
  };
  const isOwn = () => NUMBERS.some(key => own[key].value !== '');

  const chosen = make('p');
  const search = make('input', { type: 'search', placeholder: 'Brand or model', autocomplete: 'off' });
  const matches = make('div', { className: 'matches' });
  const hint = make('p', { role: 'status' });
  const asked = make('p', { role: 'status', className: 'asked' });
  const box = (key, text) => {
    const label = labelled(text, own[key]);
    if (units[key]) label.append(units[key].select);
    return label;
  };

  function show() {
    const fan = !isOwn() && fans[model];
    chosen.replaceChildren();
    if (!fan) return;
    const speed = fan.airVelocity ? ` and ${fan.airVelocity} m/min` : '';
    chosen.append(`${fan.name}. ${fan.sweep} cm across, ${fan.airDelivery} m³/min${speed}. `);
    if (fan.source.startsWith('https:'))
      chosen.append(
        make('a', {
          href: fan.source,
          target: '_blank',
          rel: 'noreferrer',
          textContent: 'Where this comes from',
        }),
      );
  }
  /** Fills the boxes. Empty ones mean the fan from the list. */
  function write(numbers) {
    for (const key of NUMBERS) own[key].value = numbers[key] ?? '';
    for (const { select } of Object.values(units)) select.selectedIndex = 0;
    search.value = '';
    asked.textContent = '';
    find();
    show();
  }
  function pick(id) {
    model = id;
    write({});
    changed();
  }
  function find() {
    const found = searchFans(fans, search.value, Infinity);
    matches.replaceChildren(...found.slice(0, SHOWN).map(({ id, fan }) => button(fan.name, () => pick(id))));
    hint.textContent = !search.value.trim()
      ? ''
      : !found.length
        ? 'Not in the list. Type its blade size instead.'
        : found.length > SHOWN
          ? `${found.length - SHOWN} more. Type more of the model number.`
          : '';
  }
  /** Nothing is looked up by the app itself, because that would take a server. */
  async function ask() {
    const question = fanQuestion(search.value);
    try {
      await navigator.clipboard.writeText(question);
      asked.textContent =
        'Copied. Paste it into an AI assistant, with a photo if you don’t know the model, and type in what it finds.';
    } catch {
      asked.textContent = question; // no access to the clipboard, so it has to be copied by hand
    }
  }
  search.addEventListener('input', find);
  search.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault(); // don't save the whole form
    matches.querySelector('button')?.click();
  });
  for (const key of NUMBERS) own[key].addEventListener('input', show);

  return {
    element: group(
      'Ceiling fan',
      chosen,
      labelled('Find your fan', search),
      matches,
      hint,
      box('sweep', 'Or type its blade size'),
      make('p', {
        textContent:
          'That is enough. Look it up online, or measure from the middle of the fan to the tip of a blade and double it.',
      }),
      button('Copy a question for an AI assistant', ask),
      asked,
      make('p', { textContent: 'If you find these too, the speeds get more exact.' }),
      box('airDelivery', 'Air delivery on High'),
      box('airVelocity', 'Air velocity in m/min'),
      box('blades', 'Number of blades, for the picture'),
    ),
    fill({ fan = {} }) {
      model = fan.model;
      const listed = { ...fans[model] };
      if (listed.estimate) delete listed.airDelivery; // a guess must not look typed in
      write(NUMBERS.some(key => fan[key] !== undefined) ? { ...listed, ...fan } : {});
    },
    read(room) {
      const fan = (room.fan ??= {});
      for (const key of ['model', ...NUMBERS]) delete fan[key];
      if (!isOwn()) {
        if (fans[model]) fan.model = model;
        return;
      }
      for (const key of NUMBERS) {
        const value = typed(own[key]);
        const unit = units[key];
        if (value !== undefined) fan[key] = round(unit ? value * unit.factors[unit.select.value] : value);
      }
    },
  };
}

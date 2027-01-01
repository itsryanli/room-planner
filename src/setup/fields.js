// Building blocks for the setup form. An editor is { element, fill(room), read(room) }: fill shows a room file,
// and read writes what was typed back into one.

export const number = value =>
  Object.assign(document.createElement('input'), {
    type: 'number',
    step: 'any',
    inputMode: 'decimal',
    value: value ?? '',
  });

export const tick = checked => Object.assign(document.createElement('input'), { type: 'checkbox', checked });

/** A drop-down. Options are values, or [value, text] pairs. The first one is chosen if there is no value. */
export function choice(options, value) {
  const select = document.createElement('select');
  select.append(...options.map(o => (Array.isArray(o) ? new Option(o[1], o[0]) : new Option(o, o))));
  select.value = value ?? select.options[0].value;
  return select;
}

export function labelled(text, input) {
  const label = document.createElement('label');
  label.append(text, input);
  return label;
}

export function group(title, ...children) {
  const box = document.createElement('fieldset');
  box.append(Object.assign(document.createElement('legend'), { textContent: title }), ...children);
  return box;
}

export function button(text, onclick) {
  return Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick });
}

/** What was typed, or undefined for an empty field. */
export const typed = input =>
  input.value === '' ? undefined : input.type === 'number' ? Number(input.value) : input.value;

/** An editor for plain fields. Each one is [path in the room file, label, options?]. */
export function plainEditor(title, fields) {
  const inputs = fields.map(([path, , options]) => [path.split('.'), options ? choice(options) : number()]);
  return {
    element: group(title, ...inputs.map(([, input], i) => labelled(fields[i][1], input))),
    fill(room) {
      for (const [path, input] of inputs) {
        const value = path.reduce((o, key) => o?.[key], room);
        input.value = value ?? input.options?.[0].value ?? '';
      }
    },
    read(room) {
      for (const [[parent, key], input] of inputs) {
        room[parent] ??= {};
        const value = typed(input);
        if (value === undefined) delete room[parent][key];
        else room[parent][key] = value;
      }
    },
  };
}

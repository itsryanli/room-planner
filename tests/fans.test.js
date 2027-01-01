import { describe, expect, it } from 'vitest';
import { AIR_UNITS, SPAN_UNITS, fanProblems, fanQuestion, searchFans, typicalAir } from '../src/fans.js';
import { fans } from './helpers.js';

const ids = query => searchFans(fans, query).map(r => r.id);

describe('finding a fan', () => {
  it.each([
    ['the full model number', 'F-M14JHVBWH', 'panasonic-f-m14jhvbwh'],
    ['no dash, small letters', 'fm14jhvbwh', 'panasonic-f-m14jhvbwh'],
    ['the start of a model number', 'K15UW', 'kdk-k15uw'],
    ['a colour code we do not list', 'K12UX-XYZ', 'kdk-k12ux'],
    ['brand and model', 'kdk k14zw', 'kdk-k14zw'],
  ])('by %s', (_, query, id) => expect(ids(query)[0]).toBe(id));

  it('lists a brand, and finds nothing for one it does not know', () => {
    expect(ids('panasonic')).toHaveLength(4);
    expect(ids('Acme 3000')).toEqual([]);
    expect(ids('  ')).toEqual([]);
  });

  it('asks an AI assistant about the model typed in, or about a photo', () => {
    expect(fanQuestion(' Acme 3000 ')).toMatch(/^I have this ceiling fan: Acme 3000\. Find/);
    expect(fanQuestion('')).toMatch(/^Which brand and model is the ceiling fan in my photo\? Find/);
  });
});

describe('numbers typed in', () => {
  it('needs only the blade size', () => {
    expect(fanProblems({ sweep: 132 })).toEqual([]);
    expect(fanProblems({ airDelivery: 210 })).toHaveLength(1);
  });
  it('guesses an airflow within a factor of two of every listed fan', () => {
    for (const { sweep, airDelivery } of Object.values(fans)) {
      expect(typicalAir(sweep) / airDelivery).toBeGreaterThan(0.5);
      expect(typicalAir(sweep) / airDelivery).toBeLessThan(2);
    }
  });
  it('has no complaints about the fans in the list', () => {
    for (const fan of Object.values(fans)) expect(fanProblems(fan)).toEqual([]);
  });
  it('converts units', () => {
    expect(7416 * AIR_UNITS.CFM).toBeCloseTo(210, 0);
    expect(12600 * AIR_UNITS['m³/h']).toBeCloseTo(210);
    expect(56 * SPAN_UNITS.inch).toBeCloseTo(142.24);
  });
  it('catches a value in the wrong unit', () => {
    expect(fanProblems({ sweep: 140, airDelivery: 210 })).toEqual([]);
    expect(fanProblems({ sweep: 56, airDelivery: 7416 })).toHaveLength(2);
    expect(fanProblems({ sweep: 140, airDelivery: 210, airVelocity: 2.7, blades: 0 })).toHaveLength(2);
    expect(fanProblems({ sweep: 180, airDelivery: 325 }, { width: 200, length: 400 })).toEqual([
      'That fan is too wide for this room',
    ]);
  });
});

import { batchOf, loginIdOf } from './student.shared.js';

const sixToTen = [6, 7, 8, 9, 10].map((c) => ({ class: c, sections: ['A', 'B'] }));

describe('loginIdOf / batchOf', () => {
  it('6-10 with A/B keeps the old class-6-year id and SSC batch', () => {
    expect(loginIdOf({ year: 2026, class: 8, section: 'B', roll: 4 }, sixToTen)).toBe(
      BigInt('240204'),
    );
    expect(batchOf({ year: 2026, class: 8 }, sixToTen)).toBe(2029); // year + 11 - class
  });

  it('counts from the school’s first class and the section’s place in its list', () => {
    const list = [
      { class: 0, sections: [] },
      { class: 1, sections: ['Rose', 'Lily', 'Tulip'] },
      { class: 5, sections: ['A'] },
    ];
    expect(loginIdOf({ year: 2026, class: 1, section: 'tulip', roll: 7 }, list)).toBe(
      BigInt('250307'),
    );
    expect(loginIdOf({ year: 2026, class: 0, section: '', roll: 12 }, list)).toBe(BigInt('260112'));
    expect(batchOf({ year: 2026, class: 1 }, list)).toBe(2031);
  });
});

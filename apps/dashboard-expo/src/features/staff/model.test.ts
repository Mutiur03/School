import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StaffRow } from '@/lib/api';
import {
  designationChoices,
  staffDesignationCounts,
  staffFacts,
  staffListItems,
  staffShowCounts,
  staffSubtitle,
  visibleStaff,
} from './model';

const s = (o: Partial<StaffRow>): StaffRow => ({
  id: 1,
  name: 'A',
  email: null,
  phone: '01712345678',
  designation: null,
  address: null,
  image: null,
  ...o,
});
const rows = [
  s({ id: 1, name: 'Rina Das', designation: 'Cleaner', image: 'x.jpg' }),
  s({ id: 2, name: 'Abul Hossain', designation: 'Night Guard', phone: '01955667788' }),
  s({ id: 3, name: 'Tariqul Islam', email: 'tariq@gmail.com' }),
  s({ id: 4, name: 'Kamal Mia', designation: 'Cleaner', image: 'k.jpg' }),
];

describe('staff page model', () => {
  it('groups by designation A to Z, not set last, names sorted', () => {
    const { items, headerIndices } = staffListItems(
      visibleStaff(rows, { search: '', designations: [], show: 'all' }),
    );
    assert.deepEqual(
      items.map((i) => (i.kind === 'header' ? `# ${i.label} ${i.count}` : i.s.name)),
      [
        '# Cleaner 2',
        'Kamal Mia',
        'Rina Das',
        '# Night Guard 1',
        'Abul Hossain',
        '# Designation not set 1',
        'Tariqul Islam',
      ],
    );
    assert.deepEqual(headerIndices, [0, 3, 5]);
  });
  it('filters by search (name, phone digits, email), designation and No photo', () => {
    const f = (search: string, designations: string[] = [], show: 'all' | 'nophoto' = 'all') =>
      visibleStaff(rows, { search, designations, show }).map((r) => r.id);
    assert.deepEqual(f('kamal'), [4]);
    assert.deepEqual(f('01955-667'), [2]);
    assert.deepEqual(f('tariq@'), [3]);
    assert.deepEqual(f('', ['Not set']), [3]);
    assert.deepEqual(f('', [], 'nophoto'), [2, 3]);
  });
  it('counts, subtitle, facts and form choices', () => {
    assert.deepEqual(staffShowCounts(rows), { all: 4, nophoto: 2 });
    assert.deepEqual(staffDesignationCounts(rows), [
      { value: 'Cleaner', count: 2 },
      { value: 'Night Guard', count: 1 },
      { value: 'Not set', count: 1 },
    ]);
    assert.equal(staffSubtitle(rows, 4, false), '4 staff members · 2 designations');
    assert.equal(staffSubtitle(rows, 1, true), '1 of 4 staff members');
    assert.deepEqual(
      staffFacts(rows[2]!).map((f) => f.value),
      ['01712-345678', 'tariq@gmail.com', 'Not added'],
    );
    const c = designationChoices([...rows, s({ id: 9, designation: 'Driver' })]);
    assert.equal(c[0], 'Office Assistant');
    assert.equal(c.at(-1), 'Driver');
  });
});

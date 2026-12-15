import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TeacherRow } from '@/lib/api';
import { designationChoices } from './form';

const t = (id: number, o: Partial<TeacherRow>) =>
  ({
    id,
    name: `T${id}`,
    email: `t${id}@x.bd`,
    phone: '',
    designation: null,
    address: '',
    image: null,
    signature: null,
    ...o,
  }) as TeacherRow;
const rows = [
  t(1, { designation: 'Headmaster', image: 'a.png', signature: 's.png' }),
  t(2, { designation: 'Assistant Teacher', image: 'b.png' }),
  t(3, { designation: 'Librarian' }),
];

describe('teacher form helpers', () => {
  it('offers the fixed designations plus saved ones', () => {
    const c = designationChoices(rows);
    assert.ok(c.includes('Senior Teacher') && c.includes('Librarian'));
    assert.equal(new Set(c).size, c.length);
  });
});

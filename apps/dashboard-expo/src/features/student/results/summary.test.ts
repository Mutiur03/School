import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExamSheet } from '@/lib/api';
import type { SessionMarksheet } from '@/lib/api/promotions';
import { examSummary, resultTone, sessionSummary } from './summary';

const sheet = {
  rows: [{ subject: 'Bangla' }],
  gpa: '4.63',
  is_failed: false,
  fail_count: 0,
  grand_total: 764,
} as unknown as ExamSheet;
const session = {
  examRows: [{ subject: 'Bangla' }],
  gpa: '0.00',
  result: 'Failed',
  failed: true,
  failCount: 1,
  grandTotal: '612',
  position: null,
} as unknown as SessionMarksheet;

describe('result summary', () => {
  it('reads an exam sheet, and nothing from one without marks', () => {
    assert.deepEqual(examSummary(sheet), {
      gpa: '4.63',
      result: 'Passed',
      failed: false,
      failCount: 0,
      total: '764',
      position: null,
    });
    assert.equal(examSummary({ ...sheet, rows: [] }), null);
    assert.equal(examSummary(null), null);
  });

  it('reads a session sheet, also before its result is generated', () => {
    assert.equal(sessionSummary(session)?.result, 'Failed');
    const pending = sessionSummary({ ...session, result: null, failed: false });
    assert.equal(pending?.result, null);
    assert.equal(resultTone(pending!), undefined);
    assert.equal(sessionSummary(null), null);
  });

  it('colours passed green and failed red', () => {
    assert.equal(resultTone(sessionSummary(session)!), 'red');
    assert.equal(resultTone(examSummary(sheet)!), 'green');
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError, type ExamSheet, type ExamSheetRow } from '@/lib/api';
import type { SessionMarksheet } from '@/lib/api/promotions';
import { examView, plainView, retryResult, sessionView, shortExam, subLines } from './model';

const row = (x: Partial<ExamSheetRow>): ExamSheetRow => ({
  subject: 'Mathematics',
  assessment_type: 'exam',
  full_mark: 100,
  cq: null,
  mcq: null,
  practical: null,
  marks: 84,
  grade: 'A+',
  gp: '5.00',
  highest: 99,
  papers: [],
  ...x,
});
const paper = (subject: string, marks: number, full_mark: number, highest: number) => ({
  subject,
  full_mark,
  cq: null,
  mcq: null,
  practical: null,
  marks,
  highest,
});
const sheet = (x: Partial<ExamSheet>): ExamSheet => ({
  breakdown: false,
  rows: [row({})],
  total: 84,
  grand_total: 84,
  class_highest_total: 99,
  class_highest_grand_total: 99,
  gpa: '5.00',
  fail_count: 0,
  is_failed: false,
  ...x,
});

describe('student marks', () => {
  it('keeps papers under their subject and adds up their full marks', () => {
    const v = examView(
      sheet({
        rows: [
          row({
            subject: 'Bangla',
            full_mark: null,
            marks: 118,
            grade: 'A',
            gp: '4.00',
            papers: [paper('Bangla 1st paper', 78, 100, 92), paper('2nd paper', 40, 50, 46)],
          }),
          row({}),
          row({ subject: 'Arts', assessment_type: 'continuous', full_mark: 50, marks: 44 }),
        ],
        total: 202,
        grand_total: 246,
      }),
    );
    assert.equal(v.rows[0]!.full, '150');
    assert.deepEqual(subLines(v.rows[0]!, v.parts), [
      '1st paper 78 · highest 92',
      '2nd paper 40 · highest 46',
    ]);
    assert.deepEqual(subLines(v.rows[1]!, v.parts), ['Grade point 5.00 · highest 99']);
    assert.deepEqual([v.total?.marks, v.total?.full], ['202', '250']);
    assert.deepEqual([v.grand.label, v.grand.marks, v.grand.full], ['Grand total', '246', '300']);
    assert.equal(v.continuous.length, 1);
  });

  it('shows CQ, MCQ and Practical only when a subject has them', () => {
    const v = examView(sheet({ breakdown: true, rows: [row({ cq: 56, mcq: 28 })] }));
    assert.deepEqual(v.parts, ['CQ', 'MCQ']);
    assert.equal(subLines(v.rows[0]!, v.parts)[0], 'CQ 56 · MCQ 28');
    assert.equal(v.total, null);
    assert.equal(v.grand.label, 'Total');
  });

  it('reads both exams of a session', () => {
    const v = sessionView({
      previousExam: 'Half Yearly Exam',
      yearEndExam: 'Annual Examination',
      split: true,
      examRows: [
        {
          subject: 'Bangla',
          marks: ['72', '76', '148'],
          fullMark: '200',
          passMark: '66',
          grade: 'A',
          gp: '4.00',
          highestMark: '178',
          papers: [],
        },
      ],
      continuousRows: [],
      totals: ['72', '76', '148'],
      totalFull: '200',
      grandFull: '200',
      classHighestTotal: '178',
      grandTotal: '148',
      classHighestGrandTotal: '178',
    } as unknown as SessionMarksheet);
    assert.deepEqual(v.parts, ['Half Yearly', 'Annual']);
    assert.deepEqual(subLines(v.rows[0]!, v.parts), [
      'Half Yearly 72 · Annual 76',
      'Grade point 4.00 · highest 178',
    ]);
    assert.deepEqual(v.grand.parts, ['72', '76']);
  });

  it('falls back to the marks alone', () => {
    const v = plainView([
      { subject: 'Bangla', marks: 70 },
      { subject: 'ICT', marks: null },
    ]);
    assert.equal(v.grand.marks, '70');
    assert.equal(v.rows[1]!.marks, null);
    assert.deepEqual(subLines(v.rows[0]!, []), []);
  });

  it('asks again after a lost connection, not after a refusal', () => {
    const of = (status?: number) => new ApiError({ kind: 'http', message: 'x', path: '/', status });
    assert.equal(retryResult(0, of(404)), false);
    assert.equal(retryResult(0, of(500)), true);
    assert.equal(retryResult(0, of()), true);
    assert.equal(retryResult(3, of(500)), false);
  });

  it('shortens exam names', () => {
    assert.equal(shortExam('Half Yearly Exam'), 'Half Yearly');
    assert.equal(shortExam('Exam'), 'Exam');
  });
});

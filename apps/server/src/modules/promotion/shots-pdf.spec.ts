// Throwaway: sample PDFs, old code against new.
import fs from 'node:fs';
import { jest } from '@jest/globals';
const header = { name: 'LBP High School', place: 'Panchbibi, Joypurhat', isGov: true };
const NAMES = ['Nusrat Jahan','Arif Hossain','Tanvir Ahmed','Sadia Islam','Mahin Rahman','Fahim Chowdhury','Mim Akter','Rakib Hasan','Md. Abdullah Al Mamun Chowdhury Sakib'];
const results = [6, 10].flatMap((c) => Array.from({ length: 40 }, (_, i) => ({
  enrollmentId: c * 100 + i, classLevel: c, group: null, position: i + 1, held: false, studentName: NAMES[i % NAMES.length],
  section: 'AB'[i % 2], roll: i + 1, gpa: 4.5, totalMarks: 1142 - i, grandTotal: 1142 - i, failCount: i > 35 ? 3 : 0, yearEndExamId: 1,
  saved: { status: i > 35 ? 'Failed' : 'Passed', merit: i + 1, failCount: i > 35 ? 3 : 0 },
})));
jest.unstable_mockModule('../../common/school-pdf.js', () => ({ loadSchoolHeader: async () => header }));
jest.unstable_mockModule('./session-results.js', () => ({
  loadSessionResults: async () => ({ results }),
  officialResult: (r: any) => (r.held ? 'Withheld' : r.saved.status),
  resultLabel: (r: any) => (r.held ? 'Withheld' : r.saved.status),
}));
const New = (await import('./final-result.service.js')).FinalResultService;
const Old = (await import('./final-result-old.service.js')).FinalResultService;
const prisma = {
  student_enrollments: { findMany: async () => results.map((r) => ({ id: r.enrollmentId, class: r.classLevel, next_year_roll: r.position })) },
  exams: { findMany: async () => [{ id: 1, exam_name: 'Annual Examination' }] },
} as any;
const sc = { findAll: async () => [6, 7, 8, 9, 10].map((c) => ({ class: c, sections: ['A', 'B'] })) } as any;
test('write', async () => {
  const dir = '/tmp/pdfs';
  fs.mkdirSync(dir, { recursive: true });
  const n = new New(prisma, sc), o = new Old(prisma, sc);
  const w = async (name: string, b: Promise<Buffer>) => fs.writeFileSync(`${dir}/${name}.pdf`, await b);
  await w('old-default', o.generate(1, 2026)); await w('new-default', n.generate(1, 2026));
  await w('old-nofails', o.generate(1, 2026, undefined, false)); await w('new-nofails', n.generate(1, 2026, undefined, false));
  await w('custom', n.generate(1, 2026, undefined, true, [{ key: 'name' }, { key: 'roll', title: 'Section and Roll' }, { key: 'total' }, { key: 'gpa' }, { key: 'next_class' }, { key: 'new_roll' }, { key: 'result' }, { key: 'rank', title: 'Position' }]));
  await w('bangla', n.generate(1, 2026, undefined, true, [{ key: 'name', title: 'শিক্ষার্থীর নাম' }, { key: 'roll', title: 'শাখা ও রোল' }, { key: 'total', title: 'মোট নম্বর' }, { key: 'gpa', title: 'জিপিএ' }, { key: 'fails', title: 'ফেল বিষয়' }, { key: 'next_class', title: 'পরবর্তী শ্রেণি' }, { key: 'new_roll', title: 'নতুন রোল' }, { key: 'result', title: 'চূড়ান্ত ফলাফল' }, { key: 'rank', title: 'মেধাক্রম' }]));
  await w('long', n.generate(1, 2026, undefined, true, [{ key: 'rank', title: 'Position in the whole class now' }, { key: 'name', title: 'Name of the Student' }, { key: 'roll', title: 'Section and Roll Number' }, { key: 'total', title: 'Grand Total (Obtained Marks)' }, { key: 'gpa', title: 'Grade Point Average' }, { key: 'fails', title: 'Number of Failed Subjects' }, { key: 'next_class', title: 'Promoted to Class' }, { key: 'new_roll', title: 'Representativeness Roll' }, { key: 'result', title: 'Congratulations' }]));
  const heldRow = (id: number, c: number, name: string) => ({ ...results[0], enrollmentId: id, classLevel: c, held: true, studentName: name, roll: id % 100, saved: { status: 'Withheld', merit: 0, failCount: 0 } });
  const base = results.filter((r) => r.position <= 6);
  results.splice(0, results.length, ...base, heldRow(650, 6, 'Imran Kabir'), heldRow(641, 6, 'Md. Abdullah Al Mamun Chowdhury Sakib'), heldRow(1050, 10, 'Puja Rani Roy'), heldRow(701, 7, 'Only Held'));
  await w('held', n.generate(1, 2026));
  await w('heldnorank', n.generate(1, 2026, undefined, true, [{ key: 'name' }, { key: 'roll' }, { key: 'total' }, { key: 'gpa' }, { key: 'fails' }, { key: 'next_class' }, { key: 'new_roll' }]));
  await w('few', n.generate(1, 2026, undefined, true, [{ key: 'roll' }, { key: 'gpa' }]));
});

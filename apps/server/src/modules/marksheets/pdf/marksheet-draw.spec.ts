import sharp from 'sharp';
import { renderSessionMarksheetsPDF } from './marksheet-draw.js';

// Pure pdfkit rendering: no DB, no R2.
const png = (background: string) =>
  sharp({ create: { width: 60, height: 30, channels: 4, background } })
    .png()
    .toBuffer();

const page = {
  result: {
    enrollmentId: 1,
    studentName: 'Rahim',
    classLevel: 6,
    section: 'A',
    roll: 1,
    group: null,
    subjects: [],
    totalMarks: 0,
    grandTotal: 0,
    gpa: 0,
    failCount: 0,
    position: 1,
    officialResult: 'Passed',
  },
  previousExamName: 'Half Yearly',
  yearEndExamName: 'Annual',
  resultDate: null,
  returnDate: null,
} as any;
const school = {
  ownership: null,
  name: 'Test School',
  location: null,
  eiin: null,
  website: null,
  phone: null,
  logoKey: null,
  logoEtag: null,
};

it('stores the logo and signatures once, however many pages use them', async () => {
  const [logo, teacher, head] = await Promise.all([png('red'), png('blue'), png('green')]);
  const render = (pages: number) =>
    renderSessionMarksheetsPDF(
      2026,
      'v1',
      Array.from({ length: pages }, () => page),
      async () => ({ teacher, head }),
      school,
      logo,
    );
  const images = (pdf: Buffer) => pdf.toString('latin1').match(/\/Subtype \/Image/g)?.length ?? 0;
  const [one, five] = await Promise.all([render(1), render(5)]);

  expect(five.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(5);
  expect(images(one)).toBeGreaterThanOrEqual(3);
  expect(images(five)).toBe(images(one));
}, 30_000);

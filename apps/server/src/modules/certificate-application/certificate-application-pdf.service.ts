import path from 'path';
import { Inject, Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  APPLICANT_ID_TYPE_LABELS,
  APPLICATION_DOCUMENT_LABELS,
  districts,
  upazilas,
  type CertificateApplicationData,
} from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';

const FONT = path.resolve('public/fonts/SolaimanLipi.ttf');
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const bnNum = (v: string | number) => String(v).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
const EXAM_BN: Record<string, string> = { SSC: 'এসএসসি', JSC: 'জেএসসি' };
const placeBn = (upazilaId: string | null, districtId: string | null) =>
  [
    upazilas.find((u) => u.id === upazilaId)?.bn,
    districts.find((d) => d.id === districtId)?.bn,
  ].filter(Boolean) as string[];

/** "ক", "ক ও খ", "ক, খ ও গ". */
const listBn = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ও ${items.at(-1)}`;

export type School = {
  name: string;
  nameBn: string | null;
  upazila: string | null;
  district: string | null;
  gender: string | null;
};

/**
 * The text of the Bangla application to the headmaster (printed, signed, handed in at the school).
 * The school is named with upazila + district only (never its full address).
 */
export function applicationContent(d: CertificateApplicationData, s: School, createdAt: Date) {
  const male = s.gender === 'Boys' || (s.gender !== 'Girls' && d.gender !== 'Female');
  const exam = EXAM_BN[d.exam];
  const docs = listBn(d.documents.map((k) => APPLICATION_DOCUMENT_LABELS[k].bn));
  // Possessive: ছাত্রের / ছাত্রীর.
  const student = male ? 'ছাত্রের' : 'ছাত্রীর';
  // "আমার" (self), "আমার ছেলের" (parent), "আমার ভাইয়ের" (sibling), "আমার নাতির" (grandparent).
  const kin = {
    self: '',
    father: male ? 'ছেলের' : 'মেয়ের',
    mother: male ? 'ছেলের' : 'মেয়ের',
    brother: male ? 'ভাইয়ের' : 'বোনের',
    sister: male ? 'ভাইয়ের' : 'বোনের',
    dada: male ? 'নাতির' : 'নাতনির',
    dadi: male ? 'নাতির' : 'নাতনির',
    nana: male ? 'নাতির' : 'নাতনির',
    nani: male ? 'নাতির' : 'নাতনির',
  }[d.applicant_relation];
  const applicant =
    d.applicant_relation === 'self'
      ? d.student_name_bn
      : d.applicant_relation === 'father'
        ? d.father_name_bn
        : d.applicant_relation === 'mother'
          ? d.mother_name_bn
          : 'applicant_name_bn' in d
            ? (d.applicant_name_bn ?? '')
            : '';
  const [upazila, district] = placeBn(d.address_upazila, d.address_district);
  const idLabel = APPLICANT_ID_TYPE_LABELS[d.applicant_id_type].bn;
  return {
    /** The day it was applied, Bangladesh time: ১২/১২/২০২৬. */
    date: bnNum(
      createdAt.toLocaleDateString('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    ),
    to: [
      'প্রধান শিক্ষক,',
      `${s.nameBn || s.name},`,
      `${placeBn(s.upazila, s.district).join(', ')}।`,
    ],
    subject: `বিষয়: ${exam} ${docs}-এর জন্য আবেদন।`,
    body: `বিনীত নিবেদন এই যে, ${['আমার', kin].filter(Boolean).join(' ')} ${exam} ${docs} উত্তোলন করা প্রয়োজন। নিচে প্রয়োজনীয় তথ্য উল্লেখ করা হলো। বিষয়টি সদয় বিবেচনাপূর্বক ${docs} প্রদানে আপনার একান্ত মর্জি হয়।`,
    info: [
      [`${student} নাম`, d.student_name_bn],
      ['পিতা', d.father_name_bn],
      ['মাতা', d.mother_name_bn],
      ['পরীক্ষার নাম', exam],
      ['পাসের সাল', bnNum(d.passing_year)],
      ['রোল নম্বর', bnNum(d.roll)],
      ['রেজিস্ট্রেশন নম্বর', bnNum(d.registration_no)],
    ] as [string, string][],
    applicant,
    address: [
      `${d.address_village_road_bn}, ${d.address_post_office_bn},`,
      `${[upazila, district].filter(Boolean).join(', ')}।`,
      `মোবাইল: ${bnNum(d.mobile)}`,
      `${idLabel} নং: ${bnNum(d.applicant_id_no)}`,
    ],
    attachments: [
      `আবেদনকারীর ${idLabel} ${d.applicant_id_type === 'nid' ? 'কার্ডের' : 'সনদের'} ফটোকপি।`,
      'আবেদনকারীর পাসপোর্ট আকারের এক কপি রঙিন ছবি।',
      `${student} ${exam} রেজিস্ট্রেশন কার্ডের ফটোকপি।`,
      `${student} ${exam} প্রবেশপত্রের ফটোকপি।`,
    ],
  };
}

const MARGIN = 50;
const SIZE = 13;
const GAP = 12;

/** One A4 page, all regular weight, left aligned except the justified body. */
export function renderApplicationPdf(c: ReturnType<typeof applicationContent>, pending: boolean) {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width - MARGIN * 2;
  doc.registerFont('bn', FONT).font('bn').fontSize(SIZE).lineGap(2);

  // Passport-size photo box (35 x 45 mm), top right; the applicant pastes the photo here.
  const photoW = 99;
  const photoH = 128;
  const photoX = doc.page.width - MARGIN - photoW;
  doc.save().lineWidth(0.8).rect(photoX, MARGIN, photoW, photoH).stroke().restore();
  doc.text('ছবি', photoX, MARGIN + photoH / 2 - SIZE / 2, { width: photoW, align: 'center' });
  doc.x = MARGIN;
  doc.y = MARGIN;

  doc.text(c.date).moveDown();
  c.to.forEach((line) => doc.text(line));
  doc.moveDown().text(c.subject).moveDown();
  doc.text('জনাব,');
  doc.text(c.body, { width, align: 'justify' }).moveDown(0.5);

  const labelX = MARGIN;
  const valueX = labelX + 130;
  for (const [label, value] of c.info) {
    const y = doc.y;
    doc.text(label, labelX, y, { lineBreak: false });
    doc.text(':', valueX, y, { lineBreak: false });
    doc.text(value, valueX + 10, y, { width: width - (valueX + 10 - MARGIN) });
  }

  // Signature block: "স্বাক্ষর" with the line to sign on to its right.
  const signW = 260;
  const signX = MARGIN;
  doc.moveDown(0.8).text('আপনার বিশ্বস্ত-', signX, doc.y, { width: signW });
  const signY = doc.y + 24;
  doc.text('স্বাক্ষর:', signX, signY, { lineBreak: false });
  const lineX = signX + doc.widthOfString('স্বাক্ষর:') + 6;
  const lineY = signY + doc.currentLineHeight() - 3;
  doc
    .save()
    .lineWidth(0.8)
    .dash(2, { space: 2 })
    .moveTo(lineX, lineY)
    .lineTo(lineX + 170, lineY)
    .stroke()
    .restore();
  doc.text(`(${c.applicant})`, signX, signY + doc.currentLineHeight(true) + 4, {
    width: signW,
  });
  c.address.forEach((line) => doc.text(line, signX, doc.y, { width: signW }));

  doc.moveDown(GAP / SIZE).text('সংযুক্তি:', MARGIN, doc.y);
  c.attachments.forEach((line, i) =>
    doc.text(`${bnNum(i + 1)}। ${line}`, MARGIN, doc.y, { width }),
  );

  if (pending) {
    const cx = doc.page.width / 2;
    const cy = doc.page.height / 2;
    doc.save().font('Times-Bold').fontSize(90);
    // Box sized from the measured word so it never wraps.
    const w = doc.widthOfString('PENDING') + 40;
    doc
      .rotate(-26, { origin: [cx, cy] })
      .opacity(0.55)
      .lineWidth(8)
      .strokeColor('#facc15')
      .rect(cx - w / 2, cy - 55, w, 110)
      .stroke()
      .fillColor('#facc15')
      .text('PENDING', cx - w / 2, cy - 38, { width: w, align: 'center', lineBreak: false })
      .restore();
  }

  doc.end();
  return done;
}

@Injectable()
export class CertificateApplicationPdfService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async generate(
    schoolId: number,
    data: CertificateApplicationData,
    createdAt: Date,
    pending = false,
  ) {
    const school = await this.prisma.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { name: true, nameBn: true, upazila: true, district: true, gender: true },
    });
    return renderApplicationPdf(applicationContent(data, school, createdAt), pending);
  }
}

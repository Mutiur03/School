import fs from 'fs';
import { Inject, Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { DEFAULT_WEEKLY_OFF_DAYS } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { SchoolService } from '../../school/school.service.js';
import { isAttendanceMonthEnded, monthRange } from './attendance-sheet.constants.js';

const STUDENTS_PER_PAGE = 40;
const FONT_REGULAR = 'Times-Roman';
const FONT_BOLD = 'Times-Bold';
const TIMES_FONT_PATHS = {
  regular: [
    process.env.MARKSHEET_FONT_REGULAR,
    'C:\\Windows\\Fonts\\times.ttf',
    '/usr/share/fonts/truetype/liberation2/LiberationSerif-Regular.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
  ].filter(Boolean) as string[],
  bold: [
    process.env.MARKSHEET_FONT_BOLD,
    'C:\\Windows\\Fonts\\timesbd.ttf',
    '/usr/share/fonts/truetype/liberation2/LiberationSerif-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',
  ].filter(Boolean) as string[],
};

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const CLASS_NAMES: Record<string, string> = {
  '6': 'Six',
  '7': 'Seven',
  '8': 'Eight',
  '9': 'Nine',
  '10': 'Ten',
};

type StudentRow = {
  studentId: number;
  roll: number | null;
  name: string;
  available: boolean;
  /** day (1–31) → status */
  days: Record<number, string>;
};

/** Prefer full URL for PDF header (customDomain). */
function formatSchoolWebsiteUrl(raw?: string | null): string | null {
  const s = raw?.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
  return `https://${s.replace(/\/+$/, '')}`;
}
function registerFonts(doc: PDFKit.PDFDocument) {
  const regular = TIMES_FONT_PATHS.regular.find((p) => fs.existsSync(p));
  const bold = TIMES_FONT_PATHS.bold.find((p) => fs.existsSync(p));
  if (regular) doc.registerFont(FONT_REGULAR, regular);
  if (bold) doc.registerFont(FONT_BOLD, bold);
}

function statusMark(status: string | undefined): string {
  if (!status) return '';
  const s = status.trim().toLowerCase();
  if (s === 'present') return 'P';
  if (s === 'absent') return 'A';
  // Sheet only shows P/A; run-away counts and displays as present.
  if (s === 'run-awayed' || s === 'runaway' || s === 'run-away') return 'P';
  return '';
}

@Injectable()
export class AttendanceSheetRenderer {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private async loadSheetData(
    schoolId: number,
    year: number,
    month: number,
    cls: number,
    section: string,
  ): Promise<{
    school:
      | (Awaited<ReturnType<typeof SchoolService.getSchoolInfo>> & {
          eiin?: string | null;
          website?: string | null;
        })
      | null;
    teacherId: number | null;
    teacherName: string | null;
    students: StudentRow[];
    daysInMonth: number;
  }> {
    const [start, end] = monthRange(year, month);
    const daysInMonth = new Date(year, month, 0).getDate();
    const ended = isAttendanceMonthEnded(year, month);

    const [schoolInfo, schoolHdr, level, enrollments, sheet] = await Promise.all([
      SchoolService.getSchoolInfo(schoolId),
      this.prisma.school.findUnique({
        where: { id: schoolId },
        select: { customDomain: true, eiin: true },
      }),
      this.prisma.levels.findFirst({
        where: { school_id: schoolId, class_name: cls, section, year },
        select: {
          teacher_id: true,
          teacher: { select: { name: true } },
        },
      }),
      this.prisma.student_enrollments.findMany({
        where: { school_id: schoolId, class: cls, section, year },
        select: {
          student_id: true,
          roll: true,
          student: { select: { name: true, available: true } },
        },
        orderBy: [{ roll: 'asc' }, { student_id: 'asc' }],
      }),
      this.prisma.attendance_sheets.findFirst({
        where: { school_id: schoolId, year, month, class: cls, section },
        select: {
          snapshot_teacher_id: true,
          snapshot_teacher_name: true,
        },
      }),
    ]);

    const websiteRaw = schoolHdr?.customDomain?.trim() || null;
    const school = schoolInfo
      ? {
          ...schoolInfo,
          eiin: schoolHdr?.eiin ?? (schoolInfo as { eiin?: string | null }).eiin,
          website: websiteRaw,
        }
      : null;
    const useSnapshot = ended && sheet?.snapshot_teacher_id != null;
    const teacherId = useSnapshot ? sheet!.snapshot_teacher_id : (level?.teacher_id ?? null);
    const teacherName = useSnapshot
      ? (sheet!.snapshot_teacher_name ?? null)
      : (level?.teacher?.name ?? null);

    // Drop orphan enrollments (no student row) so we never draw a blank line.
    const valid = enrollments.filter((e) => e.student && e.student.name?.trim());
    const studentIds = valid.map((e) => e.student_id);

    const attendance =
      studentIds.length === 0
        ? []
        : await this.prisma.attendence.findMany({
            where: {
              school_id: schoolId,
              student_id: { in: studentIds },
              date: { gte: start, lte: end },
            },
            select: { student_id: true, date: true, status: true },
          });

    const byStudent = new Map<number, Record<number, string>>();
    for (const row of attendance) {
      const day = parseInt(row.date.slice(8, 10), 10);
      if (!Number.isFinite(day) || day < 1 || day > daysInMonth) continue;
      const map = byStudent.get(row.student_id) ?? {};
      map[day] = row.status;
      byStudent.set(row.student_id, map);
    }

    // Include inactive students in roll order — no "(inactive)" label on PDF.
    const students: StudentRow[] = valid.map((e) => ({
      studentId: e.student_id,
      roll: e.roll,
      name: e.student!.name.trim(),
      available: e.student!.available ?? true,
      days: byStudent.get(e.student_id) ?? {},
    }));

    return {
      school,
      teacherId,
      teacherName,
      students,
      daysInMonth,
    };
  }

  async renderPdf(
    schoolId: number,
    year: number,
    month: number,
    cls: number,
    section: string,
  ): Promise<{
    buffer: Buffer;
    teacherId: number | null;
    teacherName: string | null;
  }> {
    const { school, teacherId, teacherName, students, daysInMonth } = await this.loadSheetData(
      schoolId,
      year,
      month,
      cls,
      section,
    );

    // Zero margins: we position everything absolutely. A non-zero bottom
    // margin makes PDFKit auto-add pages when text Y > page.maxY(), which
    // splits the last student row (roll / name / marks) across blank pages.
    const doc = new (PDFDocument as any)({
      size: 'A4',
      layout: 'portrait',
      margins: { top: 0, left: 0, right: 0, bottom: 0 },
      autoFirstPage: true,
    }) as PDFKit.PDFDocument;
    registerFonts(doc);

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      try {
        const pages = students.length === 0 ? 1 : Math.ceil(students.length / STUDENTS_PER_PAGE);
        const offWeekdays =
          (school as { weeklyOffDays?: number[] } | null)?.weeklyOffDays ?? DEFAULT_WEEKLY_OFF_DAYS;
        const offDays = weeklyOffDaysOfMonth(year, month, offWeekdays);

        for (let pageIdx = 0; pageIdx < pages; pageIdx++) {
          if (pageIdx > 0) doc.addPage();
          const slice = students.slice(
            pageIdx * STUDENTS_PER_PAGE,
            (pageIdx + 1) * STUDENTS_PER_PAGE,
          );
          this.drawPage(doc, {
            school,
            year,
            month,
            cls,
            section,
            daysInMonth,
            offDays,
            students: slice,
            pageIdx,
            pageCount: pages,
            rowOffset: pageIdx * STUDENTS_PER_PAGE,
          });
        }
        doc.end();
      } catch (e) {
        reject(e);
      }
    });

    return { buffer, teacherId, teacherName };
  }

  private drawPage(
    doc: PDFKit.PDFDocument,
    opts: {
      school:
        | (Awaited<ReturnType<typeof SchoolService.getSchoolInfo>> & {
            eiin?: string | null;
            website?: string | null;
          })
        | null;
      year: number;
      month: number;
      cls: number;
      section: string;
      daysInMonth: number;
      /** Day numbers (1–31) that fall on the school's weekly off days: shaded columns. */
      offDays: number[];
      students: StudentRow[];
      pageIdx: number;
      pageCount: number;
      rowOffset: number;
    },
  ) {
    const {
      school,
      year,
      month,
      cls,
      section,
      daysInMonth,
      offDays,
      students,
      pageIdx,
      pageCount,
    } = opts;

    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const marginX = 16;
    const marginTop = 16;
    const contentW = pageW - marginX * 2;
    const cellOpts = { lineBreak: false as const };

    // Dense portrait layout — pack as many student rows as fit.
    const FONT_GOVT = 8;
    const FONT_SCHOOL = 13;
    const FONT_PLACE = 10.5;
    const FONT_META = 9;
    const FONT_TITLE = 11;
    const FONT_INFO = 11;
    const FONT_COL_HEADER = 8;
    const FONT_BODY = 7;
    const FONT_MARK = 6.5;

    // —— Header ——
    let y = marginTop;
    doc.fillColor('#1a1a1a');
    // Only government schools carry the republic line.
    if (school?.ownership === 'Government') {
      doc
        .font(FONT_BOLD)
        .fontSize(FONT_GOVT)
        .text("Government of the People's Republic of Bangladesh", marginX, y, {
          width: contentW,
          align: 'center',
          ...cellOpts,
        });
      y += FONT_GOVT + 3;
    }

    const schoolName = (school?.name || 'School').toUpperCase();
    let nameSize = FONT_SCHOOL;
    doc.font(FONT_BOLD);
    while (doc.fontSize(nameSize).widthOfString(schoolName) > contentW - 6 && nameSize > 9) {
      nameSize--;
    }
    doc.fontSize(nameSize).text(schoolName, marginX, y, {
      width: contentW,
      align: 'center',
      ...cellOpts,
    });
    y += nameSize + 2;

    const placeParts = [school?.upazila, school?.district].filter(Boolean);
    // Upazila + district only; the full address never goes on a PDF.
    const placeLine = placeParts.join(', ');
    if (placeLine) {
      doc
        .font(FONT_BOLD)
        .fontSize(FONT_PLACE)
        .text(placeLine, marginX, y, {
          width: contentW,
          align: 'center',
          ...cellOpts,
        });
      y += FONT_PLACE + 2;
    }

    // Same as marksheet: website URL alone, then EIIN / phone at same size.
    const websiteUrl = formatSchoolWebsiteUrl(
      (school as { website?: string | null; customDomain?: string | null } | null)?.website ??
        (school as { customDomain?: string | null } | null)?.customDomain,
    );
    if (websiteUrl) {
      doc
        .font(FONT_BOLD)
        .fontSize(FONT_META)
        .text(websiteUrl, marginX, y, {
          width: contentW,
          align: 'center',
          ...cellOpts,
        });
      y += FONT_META + 2;
    }

    const metaBits: string[] = [];
    if (school?.eiin) metaBits.push(`EIIN: ${school.eiin}`);
    if (school?.phone) metaBits.push(`Phone: ${school.phone}`);
    if (metaBits.length) {
      doc
        .font(FONT_BOLD)
        .fontSize(FONT_META)
        .text(metaBits.join('  ·  '), marginX, y, {
          width: contentW,
          align: 'center',
          ...cellOpts,
        });
      y += FONT_META + 2;
    }

    y += 6;

    doc
      .font(FONT_BOLD)
      .fontSize(FONT_TITLE)
      .fillColor('#1e3a5f')
      .text('MONTHLY ATTENDANCE SHEET', marginX, y, {
        width: contentW,
        align: 'center',
        ...cellOpts,
      });
    y += FONT_TITLE + 3;

    const classLabel = CLASS_NAMES[String(cls)] || String(cls);
    const monthLabel = MONTH_NAMES[month - 1] || String(month);
    const infoLine = `Class: ${classLabel}    Section: ${section}    Month: ${monthLabel} ${year}`;
    doc
      .fillColor('#1a1a1a')
      .font(FONT_BOLD)
      .fontSize(FONT_INFO)
      .text(infoLine, marginX, y, {
        width: contentW,
        align: 'center',
        ...cellOpts,
      });
    y += FONT_INFO + 5;

    // —— Table ——
    // Pack STUDENTS_PER_PAGE rows into remaining page height.
    // Leave 1.5" blank at the bottom (signatures / stamps when printed).
    const tableTop = y;
    const footerReserve = 1.5 * 72; // 1.5 inches in PDF points
    const tableBottom = Math.min(pageH - footerReserve, doc.page.maxY() - 2);
    const availableH = Math.max(120, tableBottom - tableTop);

    const headerRowH = FONT_COL_HEADER + 6;
    const rowH = (availableH - headerRowH) / STUDENTS_PER_PAGE;
    const rowsToDraw = students.length;

    // Name col ~126pt in reference landscape; keep similar on portrait.
    const rollW = 20;
    const presentW = 16;
    const absentW = 16;
    const nameW = 95;
    const dayAreaW = contentW - rollW - nameW - presentW - absentW;
    const dayW = dayAreaW / daysInMonth;

    const colX = {
      roll: marginX,
      name: marginX + rollW,
      day0: marginX + rollW + nameW,
      present: marginX + rollW + nameW + dayAreaW,
      absent: marginX + rollW + nameW + dayAreaW + presentW,
    };

    const vLines = [
      colX.name,
      colX.day0,
      ...Array.from({ length: daysInMonth - 1 }, (_, i) => colX.day0 + (i + 1) * dayW),
      colX.present,
      colX.absent,
    ];

    const drawVLines = (top: number, h: number) => {
      for (const x of vLines) {
        doc
          .moveTo(x, top)
          .lineTo(x, top + h)
          .stroke();
      }
    };

    /** Shades the weekly off-day columns of one band (header or row). */
    const shadeOffDays = (top: number, h: number, color: string) => {
      for (const d of offDays) {
        doc
          .save()
          .rect(colX.day0 + (d - 1) * dayW, top, dayW, h)
          .fill(color);
        doc.restore();
      }
    };

    // Header
    doc.save().rect(marginX, tableTop, contentW, headerRowH).fill('#e8eef5');
    doc.restore();
    shadeOffDays(tableTop, headerRowH, '#cfd8e3');
    doc.strokeColor('#1a1a1a').lineWidth(0.55);
    doc.rect(marginX, tableTop, contentW, headerRowH).stroke();
    drawVLines(tableTop, headerRowH);

    const headerY = tableTop + (headerRowH - FONT_COL_HEADER) / 2;
    doc.fillColor('#1a1a1a').font(FONT_BOLD).fontSize(FONT_COL_HEADER);
    doc.text('Roll', colX.roll, headerY, {
      width: rollW,
      align: 'center',
      ...cellOpts,
    });
    doc.text('Student Name', colX.name + 2, headerY, {
      width: nameW - 4,
      align: 'left',
      ...cellOpts,
    });
    for (let d = 1; d <= daysInMonth; d++) {
      doc.text(String(d), colX.day0 + (d - 1) * dayW, headerY, {
        width: dayW,
        align: 'center',
        ...cellOpts,
      });
    }
    doc.text('P', colX.present, headerY, {
      width: presentW,
      align: 'center',
      ...cellOpts,
    });
    doc.text('A', colX.absent, headerY, {
      width: absentW,
      align: 'center',
      ...cellOpts,
    });

    // Body — only real students (no empty pad rows after list ends)
    let rowY = tableTop + headerRowH;
    for (let i = 0; i < rowsToDraw; i++) {
      const student = students[i];
      const isAlt = i % 2 === 1;

      if (isAlt) {
        doc.save().rect(marginX, rowY, contentW, rowH).fill('#f7f9fc');
        doc.restore();
      }
      shadeOffDays(rowY, rowH, '#e5eaf0');

      doc.strokeColor('#1a1a1a').lineWidth(0.35);
      doc.rect(marginX, rowY, contentW, rowH).stroke();
      drawVLines(rowY, rowH);

      if (student) {
        const textY = rowY + (rowH - FONT_BODY) / 2;

        let presentCount = 0;
        let absentCount = 0;
        for (let d = 1; d <= daysInMonth; d++) {
          const st = (student.days[d] || '').trim().toLowerCase();
          if (st === 'present' || st === 'run-awayed' || st === 'runaway') presentCount++;
          else if (st === 'absent') absentCount++;
        }

        doc.fillColor('#1a1a1a').font(FONT_REGULAR).fontSize(FONT_BODY);
        doc.text(student.roll != null ? String(student.roll) : '—', colX.roll, textY, {
          width: rollW,
          align: 'center',
          ...cellOpts,
        });
        // Shrink name font to fit — never truncate.
        const nameMaxW = nameW - 3;
        let nameSize = FONT_BODY;
        doc.font(FONT_REGULAR);
        while (nameSize > 4.5 && doc.fontSize(nameSize).widthOfString(student.name) > nameMaxW) {
          nameSize -= 0.5;
        }
        const nameY = rowY + (rowH - nameSize) / 2;
        doc.fontSize(nameSize).text(student.name, colX.name + 1.5, nameY, {
          width: nameMaxW,
          align: 'left',
          ...cellOpts,
        });

        for (let d = 1; d <= daysInMonth; d++) {
          const mark = statusMark(student.days[d]);
          if (!mark) continue;
          const color = mark === 'P' ? '#166534' : '#b91c1c';
          doc
            .fillColor(color)
            .font(FONT_BOLD)
            .fontSize(FONT_MARK)
            .text(mark, colX.day0 + (d - 1) * dayW, textY, {
              width: dayW,
              align: 'center',
              ...cellOpts,
            });
        }

        doc
          .fillColor('#1a1a1a')
          .font(FONT_REGULAR)
          .fontSize(FONT_BODY)
          .text(String(presentCount), colX.present, textY, {
            width: presentW,
            align: 'center',
            ...cellOpts,
          });
        doc.text(String(absentCount), colX.absent, textY, {
          width: absentW,
          align: 'center',
          ...cellOpts,
        });
      }

      rowY += rowH;
    }

    // Outer border (header only if no students)
    const tableH = Math.max(headerRowH, rowY - tableTop);
    doc.strokeColor('#1e3a5f').lineWidth(1).rect(marginX, tableTop, contentW, tableH).stroke();

    // Page number only (no generated date)
    if (pageCount > 1) {
      doc
        .fillColor('#666666')
        .font(FONT_REGULAR)
        .fontSize(7)
        .text(`Page ${pageIdx + 1} of ${pageCount}`, marginX, pageH - 16, {
          width: contentW,
          align: 'center',
          ...cellOpts,
        });
    }
  }
}

/** Day numbers of `month` (1–12) that fall on one of `offWeekdays` (0 = Sunday … 6 = Saturday). */
export function weeklyOffDaysOfMonth(
  year: number,
  month: number,
  offWeekdays: readonly number[],
): number[] {
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const out: number[] = [];
  for (let d = 1; d <= count; d++) {
    if (offWeekdays.includes(new Date(Date.UTC(year, month - 1, d)).getUTCDay())) out.push(d);
  }
  return out;
}

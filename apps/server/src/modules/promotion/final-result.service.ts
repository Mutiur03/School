import path from 'node:path';
import PDFDocument from 'pdfkit';
import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import {
  classLabel,
  className,
  FINAL_RESULT_COLUMN_KEYS,
  FINAL_RESULT_COLUMNS,
  finalResultColumnApplies,
  withheldCell,
  withheldColumn,
  WITHHELD_MARK,
  nextClass as nextClassOf,
  type FinalResultColumnChoice,
  type FinalResultColumnKey,
  type FinalResultSort,
} from '@school/shared-schemas';
import { PRISMA } from '../../common/prisma.module.js';
import { SchoolClassesService } from '../school-classes/school-classes.service.js';
import { loadSchoolHeader } from '../../common/school-pdf.js';
import { loadSessionResults, officialResult, resultLabel } from './session-results.js';

type FinalResultRow = {
  classLevel: number;
  rank: number;
  name: string;
  section: string;
  roll: number;
  /** This year's section and roll, e.g. "A-35". */
  secRoll: string;
  total: number;
  gpa: string;
  failCount: number;
  /** Saved result: Passed / Failed / Withheld. */
  result: string;
  held: boolean;
  nextClass: string;
  nextRoll: string;
};

// A4 portrait, points.
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const ROW_HEIGHT = 21;
// At least two lines: labels such as "Total Marks" wrap in their narrow columns.
const HEAD_ROW_HEIGHT = 30;
const CELL_PAD = 7;
const FOOTER_Y = PAGE_HEIGHT - MARGIN + 6;
// Rows end above the footer rule.
const CONTENT_BOTTOM = FOOTER_Y - 14;
type Column = {
  key: FinalResultColumnKey;
  label: string;
  width: number;
  align: 'left' | 'center';
  value: (row: FinalResultRow) => string;
};
/** `width` is the smallest that fits the values; the name column takes the space that is left. */
const COLUMNS: Record<FinalResultColumnKey, Pick<Column, 'width' | 'value'>> = {
  rank: { width: 40, value: (r) => (r.result === 'Failed' ? 'Failed' : String(r.rank)) },
  name: { width: 120, value: (r) => r.name },
  roll: { width: 60, value: (r) => r.secRoll },
  total: { width: 50, value: (r) => r.total.toLocaleString('en-US') },
  gpa: { width: 40, value: (r) => r.gpa },
  fails: { width: 42, value: (r) => String(r.failCount) },
  next_class: { width: 46, value: (r) => r.nextClass },
  new_roll: { width: 52, value: (r) => r.nextRoll },
  result: { width: 60, value: (r) => r.result },
};
// Whole points, so every column edge is where it has always been.
const TABLE_WIDTH = 515;
// "Withheld" in a cell.
const WITHHELD_WIDTH = 54;
const HEAD_FONT_SIZE = 10;
const HEAD_FONT_SIZE_MIN = 7;
// The built-in Times fonts only draw Latin text; other titles (Bangla) use this one.
const BANGLA_FONT = path.resolve('public/fonts/SolaimanLipi.ttf');
const NOT_LATIN = /[^\u0020-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/;

const INK = '#000000';
const SUB_INK = '#333333';
const RULE = '#000000';

@Injectable()
export class FinalResultService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly schoolClasses: SchoolClassesService,
  ) {}

  /**
   * `withFails: false` drops the Fail Count column. `choices` picks the columns, their order and
   * titles; those that don't apply to a class are skipped on its pages. `sort` orders the
   * students of a class; by rank, withheld ones come last (by section and roll). By roll, every
   * section is its own sheet; by rank, a class is one merit list across its sections.
   */
  async generate(
    schoolId: number,
    year: number,
    classes?: number[],
    withFails = true,
    choices: FinalResultColumnChoice[] = FINAL_RESULT_COLUMN_KEYS.map((key) => ({ key })),
    sort: FinalResultSort = 'rank',
  ): Promise<Buffer> {
    const [header, session, enrollments, exams, list] = await Promise.all([
      loadSchoolHeader(this.prisma, schoolId),
      loadSessionResults(this.prisma, schoolId, year),
      this.prisma.student_enrollments.findMany({
        where: { school_id: schoolId, year, student: { available: true } },
        select: {
          id: true,
          class: true,
          next_year_roll: true,
          next_year_section: true,
        },
      }),
      this.prisma.exams.findMany({
        where: { school_id: schoolId, exam_year: year, is_year_end: true },
        select: { id: true, exam_name: true },
      }),
      this.schoolClasses.findAll(schoolId),
    ]);
    const finalClass = list.at(-1)?.class;
    const classTitle = (cls: number) => classLabel(cls);
    const examName = new Map(exams.map((e) => [e.id, e.exam_name]));

    const enrollmentById = new Map(enrollments.map((row) => [row.id, row]));
    const listsHeld = new Set(
      [...new Set(session.results.map((r) => r.classLevel))].filter((cls) => {
        const others = session.results.filter((r) => r.classLevel === cls && !r.held);
        return !others.length || others.some((r) => r.saved.merit > 0);
      }),
    );
    const rows: FinalResultRow[] = session.results
      .map((result) => {
        if (classes?.length && !classes.includes(result.classLevel)) return null;
        const enrollment = enrollmentById.get(result.enrollmentId);
        // Only generated (saved) results: never the live calculation. Withheld students are
        // listed too, once their class has results (or nobody in it can have one).
        const official = officialResult(result);
        const ranked = result.saved.merit > 0 && (official === 'Passed' || official === 'Failed');
        if (!enrollment || !(result.held ? listsHeld.has(result.classLevel) : ranked)) return null;
        const isFinal = result.classLevel === finalClass;
        const nextClass = isFinal
          ? ''
          : className(
              official === 'Passed'
                ? (nextClassOf(result.classLevel, list) ?? result.classLevel)
                : result.classLevel,
            );
        return {
          classLevel: result.classLevel,
          rank: result.saved.merit,
          name: result.studentName,
          section: result.section ?? '',
          roll: result.roll,
          secRoll: result.section ? `${result.section}-${result.roll}` : String(result.roll),
          total: result.grandTotal, // exam + continuous
          gpa: result.gpa.toFixed(2),
          failCount: result.saved.failCount,
          result: resultLabel(result) ?? '',
          held: result.held,
          nextClass,
          nextRoll: isFinal || !enrollment.next_year_roll ? '' : String(enrollment.next_year_roll),
        };
      })
      .filter((row): row is FinalResultRow => row !== null)
      .sort(
        (a, b) =>
          a.classLevel - b.classLevel ||
          (sort === 'rank' ? Number(a.held) - Number(b.held) : 0) ||
          (a.held || sort === 'roll'
            ? a.section.localeCompare(b.section) || a.roll - b.roll
            : a.rank - b.rank) ||
          a.name.localeCompare(b.name),
      );

    const doc = new (PDFDocument as any)({
      size: 'A4',
      layout: 'portrait',
      margin: MARGIN,
      autoFirstPage: false,
      bufferPages: true,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));

    let headSize = HEAD_FONT_SIZE;
    const headFont = (label: string) => {
      if (NOT_LATIN.test(label)) doc.font(BANGLA_FONT);
      else doc.font('Times-Bold');
      return doc.fontSize(headSize);
    };
    // Columns widen to fit the longest word of their title, at the cost of the name column. When
    // many long titles don't fit together, they all print smaller.
    const columnsFor = (lastClass: boolean, anyHeld: boolean): Column[] => {
      const shown = choices.filter(
        (c) => finalResultColumnApplies(c.key, lastClass) && (withFails || c.key !== 'fails'),
      );
      // Every chosen column belongs to the other kind of class: still list the students.
      if (!shown.length) shown.push({ key: 'name' });
      const keys = shown.map((c) => c.key);
      const least = (key: FinalResultColumnKey) =>
        anyHeld && key === withheldColumn(keys)
          ? Math.max(COLUMNS[key].width, WITHHELD_WIDTH)
          : COLUMNS[key].width;
      const fit = () =>
        shown.map(({ key, title }): Column => {
          const label = title || FINAL_RESULT_COLUMNS[key];
          headFont(label);
          // pdfkit counts the space after a word when it decides where to wrap.
          const word = Math.max(...label.split(/(?<= )/).map((w) => doc.widthOfString(w)));
          return {
            key,
            label,
            align: key === 'name' ? 'left' : 'center',
            value: (r) => {
              const value = COLUMNS[key].value(r);
              return r.held ? withheldCell(key, value, keys) : value;
            },
            width: Math.max(least(key), Math.ceil(word + CELL_PAD * 2)),
          };
        });
      const sum = (list: { width: number }[]) => list.reduce((w, c) => w + c.width, 0);
      headSize = HEAD_FONT_SIZE;
      let columns = fit();
      while (sum(columns) > TABLE_WIDTH && headSize > HEAD_FONT_SIZE_MIN) {
        headSize -= 0.5;
        columns = fit();
      }
      const over = sum(columns) - TABLE_WIDTH;
      if (over > 0) {
        // Still too wide: give back the widening evenly, never the room the values need.
        const widened = sum(columns) - columns.reduce((w, c) => w + least(c.key), 0);
        for (const c of columns) c.width -= ((c.width - least(c.key)) / widened) * over;
        return columns;
      }
      const nameColumn = columns.find((c) => c.key === 'name');
      if (nameColumn) nameColumn.width -= over;
      else {
        const scale = TABLE_WIDTH / sum(columns);
        for (const c of columns) c.width *= scale;
      }
      return columns;
    };

    // One sheet per class, or per section of it when listed by roll.
    const sheets = new Map<string, FinalResultRow[]>();
    for (const row of rows) {
      const section = sort === 'roll' && row.section ? ` - Section ${row.section}` : '';
      const sheet = `${classTitle(row.classLevel)}${section}`;
      const list = sheets.get(sheet);
      if (list) list.push(row);
      else sheets.set(sheet, [row]);
    }

    const titleFor = (classLevel: number) => {
      const id = session.results.find((x) => x.classLevel === classLevel)?.yearEndExamId;
      return `${(id != null && examName.get(id)) || 'Final Result'} - ${year}`;
    };
    let title = '';
    let y = 0;

    const centered = (text: string, font: string, size: number, color = INK, gap = 4) => {
      doc.font(font).fontSize(size).fillColor(color);
      doc.text(text, MARGIN, y, { width: CONTENT_WIDTH, align: 'center', lineBreak: false });
      y += doc.currentLineHeight() + gap;
    };

    const pageSheet: string[] = []; // sheet of each page, for per-sheet page numbers
    const newPage = (sheet: string) => {
      doc.addPage({ size: 'A4', layout: 'portrait', margin: MARGIN });
      pageSheet.push(sheet);
      y = MARGIN;
    };
    // School block, double rule, result title, then the class (and section) centered under it.
    const addPage = (sheet = '', classLevel = 0) => {
      newPage(sheet);
      y = MARGIN - 8;
      if (header.isGov) {
        centered(
          "Government of the People's Republic of Bangladesh",
          'Times-Roman',
          10,
          SUB_INK,
          3,
        );
      }
      centered(header.name ?? '', 'Times-Bold', 18, INK, 3);
      if (header.place) centered(header.place, 'Times-Roman', 10, SUB_INK, 2);
      y += 6;
      doc
        .lineWidth(1.2)
        .moveTo(MARGIN, y)
        .lineTo(PAGE_WIDTH - MARGIN, y)
        .stroke(RULE);
      doc
        .lineWidth(0.5)
        .moveTo(MARGIN, y + 2.5)
        .lineTo(PAGE_WIDTH - MARGIN, y + 2.5)
        .stroke(RULE);
      y += 14;
      title = titleFor(classLevel);
      centered(title, 'Times-Bold', 13, INK, 4);
      if (sheet) centered(sheet, 'Times-Bold', 12, INK, 0);
      y += 12;
    };

    // Text vertically centered in a cell, with side padding; long names end in an ellipsis.
    const cellText = (text: string, x: number, top: number, col: Column, height: number) => {
      const lh = doc.currentLineHeight();
      doc.text(text, x + CELL_PAD, top + (height - lh) / 2 + 1, {
        width: col.width - CELL_PAD * 2,
        height: lh,
        align: col.align,
        lineBreak: false,
        ellipsis: true,
      });
    };

    const drawGridRow = (columns: Column[], top: number, height: number, outer = 0.5) => {
      let x = MARGIN;
      doc.lineWidth(0.5).strokeColor(RULE);
      for (const col of columns) {
        doc.rect(x, top, col.width, height).stroke();
        x += col.width;
      }
      if (outer > 0.5) {
        doc
          .lineWidth(outer)
          .moveTo(MARGIN, top)
          .lineTo(MARGIN + CONTENT_WIDTH, top)
          .stroke();
        doc
          .lineWidth(outer)
          .moveTo(MARGIN, top + height)
          .lineTo(MARGIN + CONTENT_WIDTH, top + height)
          .stroke();
      }
    };

    const drawTableHeader = (columns: Column[]) => {
      // Titles wrap in narrow columns; the row grows past two lines only when one needs it.
      const heights = columns.map((col) =>
        headFont(col.label).heightOfString(col.label, {
          width: col.width - CELL_PAD * 2,
          align: col.align,
        }),
      );
      const height = Math.max(HEAD_ROW_HEIGHT, Math.max(...heights) + 6);
      drawGridRow(columns, y, height, 1);
      let x = MARGIN;
      columns.forEach((col, i) => {
        const bangla = NOT_LATIN.test(col.label);
        headFont(col.label).fillColor(INK);
        // The Bangla font has no bold: a thin outline gives it the weight of the other titles.
        if (bangla) doc.lineWidth(0.3).strokeColor(INK);
        doc.text(col.label, x + CELL_PAD, y + (height - heights[i]) / 2 + 1, {
          width: col.width - CELL_PAD * 2,
          align: col.align,
          ...(bangla ? { fill: true, stroke: true } : {}),
        });
        x += col.width;
      });
      y += height;
    };

    const drawRow = (columns: Column[], row: FinalResultRow) => {
      drawGridRow(columns, y, ROW_HEIGHT);
      doc.font('Times-Roman').fontSize(10).fillColor(INK);
      let x = MARGIN;
      for (const col of columns) {
        let text = col.value(row) || '-';
        // A long name is cut before its "(Withheld)", never the mark itself.
        if (row.held && text.endsWith(WITHHELD_MARK)) {
          let name = text.slice(0, -WITHHELD_MARK.length);
          while (name && doc.widthOfString(text) > col.width - CELL_PAD * 2) {
            name = name.slice(0, -1).trimEnd();
            text = `${name}…${WITHHELD_MARK}`;
          }
        }
        cellText(text, x, y, col, ROW_HEIGHT);
        x += col.width;
      }
      y += ROW_HEIGHT;
    };

    if (sheets.size === 0) {
      addPage();
      doc.font('Times-Roman').fontSize(11).fillColor(INK);
      doc.text('No finalized results are available.', MARGIN, y + 12, {
        width: CONTENT_WIDTH,
        align: 'center',
      });
    } else {
      // Every sheet starts on a fresh page.
      for (const [sheet, sheetRows] of sheets) {
        const { classLevel } = sheetRows[0];
        const columns = columnsFor(
          classLevel === finalClass,
          // The whole class, so its sections get the same columns.
          rows.some((r) => r.classLevel === classLevel && r.held),
        );
        addPage(sheet, classLevel);
        drawTableHeader(columns);
        for (const row of sheetRows) {
          if (y + ROW_HEIGHT > CONTENT_BOTTOM) {
            // Only the first page of a sheet has a header; the rows just carry on.
            newPage(sheet);
          }
          drawRow(columns, row);
        }
      }
    }

    // Footer on every page: rule, generation date, "Page X of Y" counted within the sheet.
    const generated = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Dhaka',
    });
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // writing below the margin must not add a page
      doc
        .lineWidth(0.5)
        .moveTo(MARGIN, FOOTER_Y - 4)
        .lineTo(PAGE_WIDTH - MARGIN, FOOTER_Y - 4)
        .stroke(RULE);
      doc.font('Times-Roman').fontSize(8.5).fillColor(SUB_INK);
      doc.text(`Generated on ${generated}`, MARGIN, FOOTER_Y, { lineBreak: false });
      const sheet = pageSheet[i - range.start];
      const pageNo = pageSheet.slice(0, i - range.start + 1).filter((s) => s === sheet).length;
      const pageTotal = pageSheet.filter((s) => s === sheet).length;
      doc.text(`Page ${pageNo} of ${pageTotal}`, MARGIN, FOOTER_Y, {
        width: CONTENT_WIDTH,
        align: 'right',
        lineBreak: false,
      });
    }

    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
    doc.end();
    return done;
  }
}

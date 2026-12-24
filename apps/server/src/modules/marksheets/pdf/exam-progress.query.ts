import { Prisma } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';

export type ClassProgress = { class: number; students: number; complete: number };

/**
 * Per exam and class: enrolled students (not those who left), and how many have every mark in. Same rule as the
 * results page (`buildClassResults` state !== 'missing'), in one query for all the exams instead
 * of loading every student with every mark:
 *  - a student needs a value for each non-`main` subject of the class that fits their group
 *    (no group on either side = fits), papers included;
 *  - a leftover mark row (subject not on the student's sheet) with no value also counts as missing.
 * `exam-progress.http.spec.ts` checks it against `classResults`.
 */
export async function examProgressByClass(
  schoolId: number,
  exams: { id: number; levels: number[] }[],
): Promise<Map<number, ClassProgress[]>> {
  const rows = exams.length
    ? await rlsTransaction((tx) =>
        tx.$queryRaw<{ exam_id: number; class: number; students: bigint; complete: bigint }[]>(
          Prisma.sql`
      WITH ex AS (
        SELECT id, exam_name, exam_year, levels
        FROM exams
        WHERE school_id = ${schoolId} AND id = ANY(${exams.map((e) => e.id)}::int[])
      ),
      enr AS (
        SELECT ex.id AS exam_id, ex.exam_name, ex.exam_year, en.id, en.class, en."group" AS grp
        FROM ex
        JOIN student_enrollments en
          ON en.school_id = ${schoolId} AND en.year = ex.exam_year AND en.class = ANY(ex.levels)
        JOIN students st ON st.id = en.student_id AND st.available
      ),
      entered AS (
        SELECT e.exam_id, m.enrollment_id, m.subject_id, bool_or(m.marks IS NOT NULL) AS has_mark
        FROM enr e
        JOIN marks m ON m.enrollment_id = e.id AND m.school_id = ${schoolId}
        JOIN exams x ON x.id = m.exam_id AND x.exam_name = e.exam_name
        GROUP BY e.exam_id, m.enrollment_id, m.subject_id
      ),
      sheet AS (
        SELECT e.exam_id, e.id AS enrollment_id, s.id AS subject_id
        FROM enr e
        JOIN subjects s
          ON s.school_id = ${schoolId} AND s.class = e.class AND s.year = e.exam_year
         AND s.subject_type <> 'main'
         AND (COALESCE(e.grp, '') = '' OR COALESCE(s."group", '') = '' OR s."group" = e.grp)
      ),
      incomplete AS (
        SELECT sh.exam_id, sh.enrollment_id
        FROM sheet sh
        LEFT JOIN entered n
          ON n.exam_id = sh.exam_id AND n.enrollment_id = sh.enrollment_id
         AND n.subject_id = sh.subject_id
        WHERE COALESCE(n.has_mark, false) = false
        UNION
        SELECT n.exam_id, n.enrollment_id
        FROM entered n
        WHERE NOT n.has_mark
          AND NOT EXISTS (
            SELECT 1 FROM sheet sh
            WHERE sh.exam_id = n.exam_id AND sh.enrollment_id = n.enrollment_id
              AND sh.subject_id = n.subject_id
          )
      )
      SELECT e.exam_id, e.class,
             count(*) AS students,
             count(*) FILTER (
               WHERE NOT EXISTS (
                 SELECT 1 FROM incomplete i WHERE i.exam_id = e.exam_id AND i.enrollment_id = e.id
               )
             ) AS complete
      FROM enr e
      GROUP BY e.exam_id, e.class
    `,
        ),
      )
    : [];
  const byKey = new Map(rows.map((r) => [`${r.exam_id}:${r.class}`, r]));
  // A class with no enrollments has no row: report zeros like the results page does.
  return new Map(
    exams.map((e) => [
      e.id,
      [...e.levels]
        .sort((a, b) => a - b)
        .map((cls) => {
          const r = byKey.get(`${e.id}:${cls}`);
          return {
            class: cls,
            students: Number(r?.students ?? 0),
            complete: Number(r?.complete ?? 0),
          };
        }),
    ]),
  );
}

/**
 * Idempotent seed of the `e2e` school into the test DB. Add new fixtures here (teachers, fees,
 * ...) so specs never depend on each other's data; specs that mutate data create their own rows.
 */
import { ADMIN, SCHOOL_SUBDOMAIN, STUDENTS } from './constants.mjs';
import { requireFromServer } from './paths.mjs';
import { seedSubjects } from './shots-seed.mjs';

export async function seedSchool(ownerUrl) {
  const bcrypt = requireFromServer('bcrypt');
  const pg = requireFromServer('pg');
  const hash = await bcrypt.hash(ADMIN.password, 4);
  const db = new pg.Client({ connectionString: ownerUrl });
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "School"(name, "shortName", subdomain, "updatedAt")
         SELECT 'E2E School', 'E2E', $1::text, now()
         WHERE NOT EXISTS (SELECT 1 FROM "School" WHERE subdomain = $1)`,
      [SCHOOL_SUBDOMAIN],
    );
    const { rows } = await db.query(`SELECT id FROM "School" WHERE subdomain = $1`, [
      SCHOOL_SUBDOMAIN,
    ]);
    const schoolId = rows[0].id;
    await db.query(
      `INSERT INTO school_subscriptions(school_id, status, current_period_ends_at, updated_at)
         SELECT $1, 'active', now() + interval '1 year', now()
         WHERE NOT EXISTS (SELECT 1 FROM school_subscriptions WHERE school_id = $1)`,
      [schoolId],
    );
    await db.query(
      `INSERT INTO school_classes(school_id, class, sections)
         SELECT $1, c, ARRAY['A','B'] FROM generate_series(6, 10) c ON CONFLICT DO NOTHING`,
      [schoolId],
    );
    await db.query(
      `INSERT INTO admin(username, password, school_id, role) VALUES ($1, $2, $3, 'admin')
         ON CONFLICT DO NOTHING`,
      [ADMIN.username, hash, schoolId],
    );
    await db.query(`UPDATE admin SET password = $2 WHERE username = $1 AND school_id = $3`, [
      ADMIN.username,
      hash,
      schoolId,
    ]);
    const year = new Date().getFullYear();
    for (const [i, name] of STUDENTS.entries()) {
      await db.query(
        `INSERT INTO students(login_id, name, batch, school_id) VALUES ($1, $2, $3, $4)
           ON CONFLICT DO NOTHING`,
        [800001 + i, name, String(year), schoolId],
      );
      await db.query(
        `INSERT INTO student_enrollments(student_id, class, roll, section, year, school_id)
           SELECT id, 6, $2, 'A', $3, school_id FROM students WHERE login_id = $1 AND school_id = $4
           ON CONFLICT DO NOTHING`,
        [800001 + i, i + 1, year, schoolId],
      );
    }
    await seedSubjects(db, schoolId);
  } finally {
    await db.end();
  }
}

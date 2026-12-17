// Throwaway: mirrors the subjects mockup's sample data so screenshots compare like for like.
export async function seedSubjects(db, schoolId) {
  const { rows } = await db.query(`SELECT count(*)::int n FROM subjects WHERE school_id = $1`, [schoolId]);
  if (rows[0].n > 0) return;
  for (const year of [2026, 2025]) {
    const ins = async (o) => {
      const r = await db.query(
        `INSERT INTO subjects(name, class, full_mark, pass_mark, cq_mark, mcq_mark, practical_mark,
           cq_pass_mark, mcq_pass_mark, practical_pass_mark, year, "group", assessment_type,
           parent_id, priority, subject_type, marking_scheme, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::"MarkingScheme",$18) RETURNING id`,
        [o.name, o.cls, o.full, o.pass, o.cq ?? 0, o.mcq ?? 0, o.pr ?? 0, o.cqp ?? 0, o.mcqp ?? 0,
          o.prp ?? 0, year, o.group ?? null, o.assess ?? 'exam', o.parent ?? null, o.order,
          o.type ?? 'single', o.cq || o.mcq || o.pr ? 'BREAKDOWN' : 'TOTAL', schoolId],
      );
      return r.rows[0].id;
    };
    const BK = (cq, mcq, pr, cqp, mcqp, prp) => ({ cq, mcq, pr, cqp, mcqp, prp });
    const one = (cls, name, order, full, pass, x = {}) => ins({ cls, name, order, full, pass, ...x });
    const main = async (cls, name, order, papers) => {
      const full = papers.reduce((a, p) => a + p[1], 0);
      const pass = papers.reduce((a, p) => a + p[2], 0);
      const id = await ins({ cls, name, order, full, pass, type: 'main' });
      for (const [i, p] of papers.entries())
        await one(cls, p[0], i + 1, p[1], p[2], { type: 'paper', parent: id, ...(p[3] || {}) });
    };
    for (const c of [6, 8]) {
      await main(c, 'Bangla', 1, [['Bangla 1st paper', 100, 33, BK(70, 30, 0, 23, 10, 0)], ['Bangla 2nd paper', 50, 17]]);
      await main(c, 'English', 2, [['English 1st paper', 100, 33], ['English 2nd paper', 50, 17]]);
      await one(c, 'Mathematics', 3, 100, 33, BK(70, 30, 0, 23, 10, 0));
      await one(c, 'Science', 4, 100, 33, BK(70, 30, 0, 23, 10, 0));
      await one(c, 'Bangladesh and Global Studies', 5, 100, 33, BK(70, 30, 0, 23, 10, 0));
      await one(c, 'Religion and Moral Education', 6, 100, 33, BK(70, 30, 0, 23, 10, 0));
      await one(c, 'ICT', 7, 50, 16, BK(0, 25, 25, 0, 8, 8));
      await one(c, 'Agriculture Studies', 8, 50, 17, BK(35, 15, 0, 12, 5, 0));
      await one(c, 'Physical Education', 9, 50, 17, { assess: 'continuous' });
    }
    for (const c of [9, 10]) {
      await main(c, 'Bangla', 1, [['Bangla 1st paper', 100, 33, BK(70, 30, 0, 23, 10, 0)], ['Bangla 2nd paper', 100, 33, BK(70, 30, 0, 23, 10, 0)]]);
      await main(c, 'English', 2, [['English 1st paper', 100, 33], ['English 2nd paper', 100, 33]]);
      await one(c, 'Mathematics', 3, 100, 33, BK(70, 30, 0, 23, 10, 0));
      await one(c, 'Religion and Moral Education', 4, 100, 33, BK(70, 30, 0, 23, 10, 0));
      await one(c, 'ICT', 5, 50, 16, BK(0, 25, 25, 0, 8, 8));
      for (const [n, o] of [['Physics', 6], ['Chemistry', 7], ['Biology', 8], ['Higher Mathematics', 9]])
        await one(c, n, o, 100, 33, { group: 'Science', ...BK(50, 25, 25, 17, 8, 8) });
      await one(c, 'Bangladesh and Global Studies', 10, 100, 33, { group: 'Science', ...BK(70, 30, 0, 23, 10, 0) });
      for (const [n, o] of [['History of Bangladesh', 6], ['Geography and Environment', 7], ['Civics and Citizenship', 8], ['General Science', 9]])
        await one(c, n, o, 100, 33, { group: 'Humanities', ...BK(70, 30, 0, 23, 10, 0) });
      for (const [n, o] of [['Accounting', 6], ['Finance and Banking', 7], ['Business Entrepreneurship', 8], ['General Science', 9]])
        await one(c, n, o, 100, 33, { group: 'Commerce', ...BK(70, 30, 0, 23, 10, 0) });
      await one(c, 'Physical Education, Health and Sports', 11, 100, 33, { assess: 'continuous' });
      await one(c, 'Career Education', 12, 50, 17, { assess: 'continuous' });
    }
  }
}

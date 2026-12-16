import { expect, STUDENTS, test } from '../../fixtures';
import { StudentsPage } from '../../pages/students.page';

test('lists the seeded students and filters by search', async ({ adminPage }) => {
  const students = new StudentsPage(adminPage);
  await students.goto();
  for (const name of STUDENTS) await expect(students.row(name)).toBeVisible();
  await students.search('Alice');
  await expect(students.row('E2E Alice')).toBeVisible();
  await expect(students.row('E2E Bob')).toHaveCount(0);
});

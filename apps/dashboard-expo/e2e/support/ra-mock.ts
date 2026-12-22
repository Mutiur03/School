// Throwaway: school admin API mocked with the "Running Away on tablet and laptop" sample data.
import type { Page, Route } from '@playwright/test';

const ok = (r: Route, data: unknown) =>
  r.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data }),
  });
const fail = (r: Route, message: string, status = 400) =>
  r.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, message }),
  });

const NAMES = 'Tanvir Ahmed,Nusrat Jahan,Rakib Hasan,Sumaiya Akter,Fahim Islam,Mim Khatun,Sakib Mia,Tania Sultana,Arif Hossain,Jannat Ara,Nayeem Uddin,Ritu Moni,Shuvo Das,Farzana Yasmin,Imran Khan,Laboni Akter,Mehedi Hasan,Puja Rani,Rasel Sheikh,Sadia Afrin,Tariq Aziz,Urmi Saha,Yasin Arafat,Zinia Rahman,Abir Chowdhury,Bristy Roy,Hasib Morshed,Keya Begum,Limon Mollah,Mousumi Paul,Noman Ali'.split(',');
const ABSENT = [5, 14, 23];
export interface Opts {
  save?: 'ok' | 'offline';
  students?: 'loading' | 'error' | 'empty';
  unmarked?: boolean;
  long?: boolean;
}

export async function mock(page: Page, o: Opts) {
  await page.addInitScript(() => {
    const Real = Date;
    const off = Real.parse('2026-12-22T16:00:00+06:00') - Real.now();
    class Shifted extends Real {
      constructor(...a: unknown[]) {
        if (a.length === 0) super(Real.now() + off);
        else super(...(a as [number]));
      }
      static override now() {
        return Real.now() + off;
      }
    }
    (window as unknown as { Date: unknown }).Date = Shifted;
  });
  await page.route(/\/api\//, (r) => fail(r, 'Not found', 404));
  await page.route(/\/api\/auth\/sessions\/refresh/, (r) =>
    ok(r, {
      accessToken: 'shots',
      user: { id: 1, role: 'admin', name: 'Mutiur Rahman', username: 'admin' },
    }),
  );
  await page.route(/\/api\/school(\?|$)/, (r) =>
    ok(r, {
      id: 1,
      name: 'Lalbagh Model High School',
      shortName: 'LMHS',
      nameBn: null,
      logo: null,
      headerLogo: null,
      subdomain: null,
      customDomain: null,
      district: 'Dhaka',
      upazila: 'Lalbagh',
      weeklyOffDays: [5, 6],
      classes: [
        { class: 6, sections: ['A', 'B', 'C'] },
        { class: 7, sections: ['A', 'B'] },
        { class: 8, sections: ['A', 'B', 'C'] },
        { class: 9, sections: ['Science', 'Arts'] },
        { class: 5, sections: [] },
      ],
    }),
  );
  const ran = new Set<number>();
  await page.route(/\/api\/students\/attendance-overview/, (r) => {
    if (o.students === 'loading') return new Promise<void>(() => {});
    if (o.students === 'error') return fail(r, "The server didn't answer.", 500);
    return ok(
      r,
      o.students === 'empty'
        ? []
        : NAMES.map((name, i) => ({
            id: i + 1,
            name: o.long && i % 3 === 0 ? `${name} Mohammad Abdullah Al Mamun` : name,
            class: 8,
            section: 'A',
            roll: i + 1,
            enrollment_id: 100 + i,
            login_id: `2608${i}`,
            available: i !== 30,
            has_phone: true,
          })),
    );
  });
  await page.route(/\/api\/attendance\/today/, (r) =>
    ok(r, {
      date: '2026-12-22',
      classes: [
        [8, 'A'],
        [7, 'A'],
        [9, 'Science'],
        [6, 'A'],
        [6, 'B'],
        [5, ''],
        [8, 'C'],
      ].map(([level, section]) => ({ level, section, done: true })),
    }),
  );
  await page.route(/\/api\/sms\/settings\/public/, (r) =>
    ok(r, {
      is_active: true,
      send_to_present: false,
      send_to_absent: true,
      send_to_run_awayed: true,
      present_template: '',
      absent_template: '',
      run_awayed_template: '{student_name} left {school_name} on {date}',
      sms_balance: 1240,
      school_name: 'Lalbagh Model High School',
    }),
  );
  await page.route(/\/api\/attendance(\?|$)/, (r) => {
    if (r.request().method() === 'POST') {
      const body = r.request().postDataJSON() as {
        records: { studentId: number; status: string }[];
      };
      console.log('POSTED', JSON.stringify(body));
      if (o.save === 'offline') return r.abort('internetdisconnected');
      for (const x of body.records) {
        if (x.status === 'run-awayed') ran.add(x.studentId);
        else ran.delete(x.studentId);
      }
      return ok(r, { processed: 2, present: 0, absent: 0, smsError: null });
    }
    if (/section=B/.test(r.request().url())) return ok(r, []);
    return ok(
      r,
      NAMES.slice(0, 30)
        .map((_, i) => i + 1)
        .filter((id) => !(o.unmarked && id === 30))
        .map((id) => ({
          id,
          student_id: id,
          date: '2026-12-22',
          status: ABSENT.includes(id) ? 'absent' : ran.has(id) ? 'run-awayed' : 'present',
          send_msg: ran.has(id),
        })),
    );
  });
}

export const LAPTOP = { width: 1440, height: 1112 };
export const TABLET = { width: 834, height: 1658 };
export const PHONE = { width: 390, height: 844 };
export const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  await page
    .screenshot({ path: `test-results/shots/${name}.png`, timeout: 15_000 })
    .catch((e) => console.log('SHOTFAIL', name, String(e).slice(0, 200)));
};
export const t = (p: Promise<unknown>) =>
  p.catch((e) => console.log('STEPFAIL', String(e).slice(0, 300)));
export async function open(
  page: Page,
  path: string,
  size: { width: number; height: number },
  o: Opts = {},
) {
  await page.setViewportSize(size);
  await mock(page, o);
  page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 300)));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300));
  });
  await page.goto(path);
  await page
    .getByTestId('navbar')
    .first()
    .waitFor({ timeout: 45_000 })
    .catch(() => console.log('NONAV', path));
  await page.waitForTimeout(1500);
}

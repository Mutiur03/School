import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { jest } from '@jest/globals';

jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: {} }));
jest.unstable_mockModule('@/config/r2.js', () => ({ resolveR2FileBuffer: async () => null }));
const { renderFormPdf, wrapBnEn } = await import('./form-pdf.js');
const { buildAdmissionHtml } = await import('../modules/admission/form/admission-form-pdf.js');
const { RegistrationPdfService } =
  await import('../modules/registration/registration-pdf.service.js');
const { class6Program } = await import('../modules/registration/programs/class-6.program.js');
const { class9Program } = await import('../modules/registration/programs/class-9.program.js');

/** Markup no template uses, so any raw occurrence came from a value. */
const MARK = '<iframe src="http://127.0.0.1:1/x"></iframe>';
/** Every property reads as the hostile text (except the ones a template needs as they are). */
const hostile = (fixed: Record<string, unknown>) =>
  new Proxy(fixed, { get: (t, k) => (k in t ? t[k as string] : MARK) }) as any;
const school = {
  name: MARK,
  upazila: MARK,
  district: MARK,
  phone: MARK,
  customDomain: 'school.example.test',
  subdomain: 'x',
  logo: null,
};

describe('wrapBnEn', () => {
  it('splits Bangla from the rest and escapes both', () => {
    expect(wrapBnEn('রহিম <b>&"')).toBe(
      '<span class="bn">রহিম</span><span class="en"> &lt;b&gt;&amp;&quot;</span>',
    );
    expect(wrapBnEn('')).toBe('');
    expect(wrapBnEn(null)).toBe('');
  });
});

describe('form HTML never holds a raw value', () => {
  it('admission form', async () => {
    const html = await buildAdmissionHtml(hostile({ school_id: 7, birth_date: MARK }), {
      admission: {
        findFirst: async () => ({
          instruction: MARK,
          ingikar: MARK,
          class_settings: {},
        }),
      },
      school: { findUnique: async () => school },
    } as any);
    expect(html).toContain('&lt;iframe');
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('<IFRAME');
  });

  it.each([class6Program, class9Program])('registration form', async (program) => {
    const svc = new RegistrationPdfService({
      school: { findUnique: async () => school },
    } as any);
    const row = hostile({ [program.photoField]: null });
    const out = await svc.render(
      7,
      program,
      row,
      { sections: { [MARK]: { instruction: MARK } }, attachment_instruction: MARK },
      { isHtmlPreview: true },
    );
    const { html } = out as { html: string };
    expect(html).toContain('&lt;iframe');
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('<IFRAME');
  });
});

// Needs a browser: runs on CI (Chrome is on the runner) and wherever PUPPETEER_EXECUTABLE_PATH is set.
const chrome = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));
(chrome ? describe : describe.skip)('renderFormPdf in Chrome', () => {
  it('runs no script and makes no network request, even for raw markup', async () => {
    process.env.PUPPETEER_EXECUTABLE_PATH = chrome;
    const hits: string[] = [];
    const server = http.createServer((req, res) => {
      hits.push(req.url ?? '');
      res.end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const pdf = await renderFormPdf(
        `<html><head><link rel="stylesheet" href="${base}/css"></head><body>
          <p>রহিম Rahim</p><img src="${base}/img"><iframe src="${base}/frame"></iframe>
          <script>fetch('${base}/fetch'); new Image().src = '${base}/script'</script>
          <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" onerror="fetch('${base}/onerror')">
        </body></html>`,
        'a4',
      );
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(hits).toEqual([]);
    } finally {
      await new Promise((r) => server.close(r));
    }
  }, 60_000);
});

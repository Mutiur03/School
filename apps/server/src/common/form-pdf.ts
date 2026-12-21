import puppeteer, { type Browser, type PaperFormat } from 'puppeteer';
import { esc } from './school-pdf.js';

const CHROME_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-font-subpixel-positioning',
  '--disable-features=TranslateUI',
  '--disable-ipc-flooding-protection',
  '--font-render-hinting=medium',
  '--enable-font-antialiasing',
  '--disable-extensions',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-default-apps',
  '--force-device-scale-factor=1',
  '--disable-lcd-text',
  '--lang=bn-BD',
];

const RUNS = /([\u0980-\u09FF\u0964-\u096F]+)|([^\u0980-\u09FF\u0964-\u096F]+)/g;

/**
 * Text for a form PDF: escaped, then split into Bangla and other runs so each gets its own font.
 * The only way a value may enter the HTML of the admission and registration forms.
 */
export const wrapBnEn = (text: unknown, bnClass = 'bn') =>
  esc(String(text ?? '').normalize('NFC')).replace(RUNS, (_run, bn, other) =>
    bn
      ? `<span${bnClass ? ` class="${bnClass}"` : ''}>${bn}</span>`
      : `<span class="en">${other}</span>`,
  );

/**
 * A page for HTML that holds what the public typed: no scripts, and no request leaves the browser
 * (images and fonts are inlined as `data:` URLs). Second line of defence behind the escaping.
 */
export async function openOfflinePage(browser: Browser) {
  const page = await browser.newPage();
  await page.setJavaScriptEnabled(false);
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const allowed = request.url().startsWith('data:');
    void (allowed ? request.continue() : request.abort()).catch(() => undefined);
  });
  return page;
}

/** One-page form (admission, registration) → PDF. */
export async function renderFormPdf(html: string, format: PaperFormat): Promise<Buffer> {
  const browser = await puppeteer.launch({
    headless: true,
    args: CHROME_ARGS,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
  });
  try {
    const page = await openOfflinePage(browser);
    await page.setContent(html.normalize('NFC'), { waitUntil: 'load' });
    await page.evaluateHandle('document.fonts.ready').catch(() => undefined);
    return Buffer.from(
      await page.pdf({
        format,
        printBackground: true,
        margin: { top: 24, bottom: 24, left: 24, right: 24 },
        preferCSSPageSize: true,
        pageRanges: '1',
      }),
    );
  } finally {
    await browser.close();
  }
}

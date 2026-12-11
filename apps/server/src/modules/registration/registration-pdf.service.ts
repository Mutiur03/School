import fs from 'fs';
import path from 'path';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import puppeteer from 'puppeteer';
import QRCode from 'qrcode';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { resolveR2FileBuffer } from '@/config/r2.js';
import { schoolPublicOrigin, schoolWebsiteHost } from '@/utils/schoolPublicOrigin.util.js';
import { PRISMA } from '../../common/prisma.module.js';
import type { RegistrationProgram } from './programs/registration-program.js';

const IMAGE_MIME: Record<string, string> = { '.png': 'image/png', '.webp': 'image/webp' };
const dataUri = (buffer: Buffer, key: string) =>
  `data:${IMAGE_MIME[path.extname(key).toLowerCase()] ?? 'image/jpeg'};base64,${buffer.toString('base64')}`;

export type RegistrationPdfOptions = {
  /** `?preview=1|true|inline`: skip waits, never cached. */
  isLivePreview: boolean;
  /** `?preview=html`: return the HTML instead of a PDF. */
  isHtmlPreview: boolean;
};

/** Builds the one-page registration form (HTML → PDF) for any program; the program supplies title and detail rows. */
@Injectable()
export class RegistrationPdfService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async render(
    schoolId: number,
    program: RegistrationProgram,
    registration: any,
    settings: any,
    { isLivePreview, isHtmlPreview }: RegistrationPdfOptions,
  ): Promise<{ html: string } | { pdfBuffer: Buffer }> {
    const getInstructionsForSection = (section: string) => {
      if (!settings) return null;
      const sectionLower = section?.toLowerCase();
      if (sectionLower === 'a' && settings.instruction_for_a) return settings.instruction_for_a;
      if (sectionLower === 'b' && settings.instruction_for_b) return settings.instruction_for_b;
      return null;
    };

    const sectionInstructions = getInstructionsForSection(registration.section || '');
    const attachmentInstructions = settings?.attachment_instruction || null;

    // Header shows upazila + district only, never the full address (AGENTS.md PDF rule).
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        name: true,
        upazila: true,
        district: true,
        customDomain: true,
        subdomain: true,
        logo: true,
        phone: true,
      },
    });
    if (!school) {
      throw new NotFoundException('School not found for this registration');
    }

    const schoolName = school.name?.trim() || 'School';
    const schoolAddr = [school.upazila, school.district]
      .map((s) => s?.trim())
      .filter(Boolean)
      .join(', ');
    const schoolWebHost = schoolWebsiteHost(school.customDomain);
    const schoolWeb = schoolWebHost ? `https://${schoolWebHost}` : '';

    let logoBase64 = '';
    const logoKey = school.logo;
    if (logoKey) {
      try {
        const logoBuffer = await resolveR2FileBuffer(logoKey, schoolId);
        if (logoBuffer?.length) logoBase64 = dataUri(logoBuffer, logoKey);
      } catch (logoError) {
        console.warn(`Failed to load school logo for ${program.label} PDF:`, logoError);
      }
    }

    const solaimanLipiPath = path.join('public', 'fonts', 'SolaimanLipi.woff2');
    const timesNewRomanPath = path.join('public', 'fonts', 'times.ttf');
    const solaimanLipiBase64 = fs.existsSync(solaimanLipiPath)
      ? fs.readFileSync(solaimanLipiPath).toString('base64')
      : '';
    const timesNewRomanBase64 = fs.existsSync(timesNewRomanPath)
      ? fs.readFileSync(timesNewRomanPath).toString('base64')
      : '';

    let _studentPhotoBase64 = '';
    const photoKey = registration[program.photoField];
    if (photoKey) {
      const photoBuffer = await resolveR2FileBuffer(photoKey, schoolId);
      if (photoBuffer?.length) _studentPhotoBase64 = dataUri(photoBuffer, photoKey);
    }

    const frontendDomain = schoolPublicOrigin(school);

    let qrCodeBase64 = '';
    try {
      const qrData = `${frontendDomain}${program.previewPath}${registration.id}`;
      qrCodeBase64 = await QRCode.toDataURL(qrData, {
        errorCorrectionLevel: 'H',
        margin: 1,
        width: 600,
        color: { dark: '#111111', light: '#FFFFFF' },
      });
    } catch (qrError) {
      console.warn('Failed to generate QR code for PDF:', qrError);
    }

    const wrapBnEn = (text: string) => {
      if (!text) return '';
      text = text.normalize('NFC');
      return text.replace(
        /([\u0980-\u09FF\u0964-\u096F]+)|([^\u0980-\u09FF\u0964-\u096F]+)/g,
        (match, bn, nonBn) => {
          if (bn) return `<span class="bn">${bn}</span>`;
          if (nonBn) return `<span class="en">${nonBn}</span>`;
          return match;
        },
      );
    };

    const handleList = (text: string) => {
      if (!text) return '';
      const normalizedText = text.normalize('NFC');
      return normalizedText.replace(
        /([\u0980-\u09FF\u0964-\u096F]+)|([^\u0980-\u09FF\u0964-\u096F]+)/g,
        (_, bn, nonBn) => {
          if (bn) return `<span>${bn}</span>`;
          if (nonBn) return `<span class="en">${nonBn}</span>`;
          return _;
        },
      );
    };

    const row = (label: string, value: string, rowIndex: number = 0) => {
      const oddBg = 'rgba(224, 231, 239, 0.45)';
      const evenLabelBg = 'rgba(249, 250, 251, 0.35)';
      const rowBg = rowIndex % 2 === 1 ? oddBg : 'transparent';
      const labelBg = rowIndex % 2 === 1 ? oddBg : evenLabelBg;
      const valueBg = rowIndex % 2 === 1 ? oddBg : 'transparent';

      return `
        <tr style="background:${rowBg};">
          <td style="border:1px solid #bbb;padding:4px 8px;width:270px;background:${labelBg};font-weight:500;">${wrapBnEn(label)}</td>
          <td style="border:1px solid #bbb;padding:4px 8px;background:${valueBg};">${value || '<span style="color:#aaa;">N/A</span>'}</td>
        </tr>
      `;
    };

    const joinAddr = (v: any, po: any, pc: any, upz: any, dist: any) =>
      [v, po ? (pc ? `${po} (${pc})` : po) : '', upz, dist]
        .filter(Boolean)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');

    const studentDetails = program.pdf.detailRows(registration, { wrapBnEn, joinAddr });

    let tableRows = '';
    studentDetails.forEach(([label, value], idx) => {
      tableRows += row(label, value, idx);
    });

    const titleYear = registration[program.yearField] || '';
    const section = registration.section || '';
    const roll = registration.roll || '';
    const religion = registration.religion || '';
    const isPendingStatus =
      String(registration.status || '')
        .trim()
        .toLowerCase() === 'pending';

    const currentDateTime = new Date(
      new Date().toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }),
    ).toLocaleString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
        <title>${program.pdf.docTitle}</title>
        <style>
          @page { size: A4; margin: 24px; }
          ${solaimanLipiBase64 ? `@font-face { font-family: 'SolaimanLipi'; src: url('data:font/truetype;charset=utf-8;base64,${solaimanLipiBase64}') format('woff2'); font-weight: normal; font-style: normal; font-display: block; unicode-range: U+0980-U+09FF, U+0964-U+096F; }` : ''}
          ${timesNewRomanBase64 ? `@font-face { font-family: 'TimesNewRoman'; src: url('data:font/truetype;charset=utf-8;base64,${timesNewRomanBase64}') format('truetype'); font-weight: normal; font-style: normal; font-display: block; unicode-range: U+0020-U+007F, U+00A0-U+00FF; }` : ''}
          body, html { height: 100%; margin: 0; padding: 0; page-break-inside: avoid; page-break-after: avoid; font-size: 13px; }
          .page-container { position: relative; min-height: 100vh; height: 100vh; width: 100vw; box-sizing: border-box; font-family: ${solaimanLipiBase64 ? "'SolaimanLipi', 'Noto Sans Bengali', 'Mukti', 'Solaiman Lipi'" : "'Noto Sans Bengali', 'Mukti', 'Solaiman Lipi'"}, sans-serif; background: #fff; page-break-inside: avoid; page-break-after: avoid; font-size: 1rem; }
          .watermark { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 500px; height: 500px; opacity: 0.14; z-index: 5; pointer-events: none; user-select: none; }
          .watermark img { width: 100%; height: 100%; object-fit: contain; filter: grayscale(100%) contrast(85%) brightness(145%); }
          .pending-watermark { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-26deg); z-index: 6; pointer-events: none; user-select: none; opacity: 0.65; width: 76%; border: 8px solid #facc15; padding: 10px 18px; box-sizing: border-box; background: transparent; text-align: center; }
          .pending-watermark-text { display: block; color: #facc15; text-transform: uppercase; letter-spacing: 0.08em; line-height: 1; white-space: nowrap; font-family: ${timesNewRomanBase64 ? "'TimesNewRoman', 'Times New Roman'" : "'Times New Roman'"}, serif; font-size: 100px; font-weight: 700; }
          .content-area { position: relative; z-index: 3; box-sizing: border-box; padding: 0 0 110px 0; min-height: 0; height: calc(100vh - 110px); font-size: 13px; }
          .bn, .bn * { font-family: ${solaimanLipiBase64 ? "'SolaimanLipi', 'Noto Sans Bengali', 'Mukti', 'Solaiman Lipi'" : "'Noto Sans Bengali', 'Mukti', 'Solaiman Lipi'"}, sans-serif !important; font-weight: 400 !important; font-feature-settings: "liga" 1, "kern" 1, "calt" 1; text-rendering: optimizeLegibility; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; -webkit-text-stroke: 0.01em transparent; font-variant-ligatures: common-ligatures contextual; font-size: 1rem; }
          .en, .en * { font-family: ${timesNewRomanBase64 ? "'TimesNewRoman', 'Times New Roman'" : "'Times New Roman'"}, serif !important; letter-spacing: 0.02em; font-size: 1rem; }
          * { unicode-bidi: bidi-override; direction: ltr; font-size: 1rem; }
          .header { position: relative; text-align: center; margin-bottom: 12px; padding: 12px 0 8px 0; font-size: 1rem; }
          .header-top { display: grid; grid-template-columns: 100px 1fr 95px; align-items: center; gap: 12px; width: 100%; }
          .monogram { width: 80px; height: 80px; margin-top: 2px; margin-left: 15px; display: flex; align-items: center; justify-content: center; overflow: hidden; background: transparent; }
          .monogram img { width: 100%; height: 100%; object-fit: contain; }
          .passport-photo { width: 90px; height: 110px; border: 1px solid #bbb; border-radius: 3px; overflow: hidden; background: rgba(255, 255, 255, 0.92); display: flex; align-items: center; justify-content: center; margin-top: 2px; }
          .passport-photo img { width: 100%; height: 100%; object-fit: cover; }
          .header-center { text-align: center; padding-top: 2px; }
          .qr-code { width: 90px; height: 90px; border: 1px solid #bbb; border-radius: 3px; overflow: hidden; background: rgba(255, 255, 255, 0.92); display: flex; align-items: center; justify-content: center; margin-top: 2px; margin-left: auto; }
          .qr-code img { width: 100%; height: 100%; object-fit: contain; image-rendering: crisp-edges; }
          .header .school { font-size: 1.9rem; font-weight: bold; margin-bottom: 4px; line-height: 1.2; }
          .header .addr { font-size: 1.5rem; margin-bottom: 4px; font-weight: 500; }
          .header .web { font-size: 1.5rem; }
          .title-row { font-size: 1.5rem; font-weight: 600; text-align: center; margin-top: 5px; }
          .section-row { background: #f1f5f9; font-size: 1.5rem; font-weight: 500; text-align: center; border: 1px solid #bbb; padding: 6px 0; }
          .section-row .en, .section-row .en * { font-size: 1.5rem !important; font-weight: 500 !important; }
          .instructions-section { border: 1px solid #000; border-radius: 4px; padding: 12px; margin: 8px 0; font-size: 1.2rem; line-height: 1; text-align: justify; }
          .instructions-content { white-space: pre-line; text-align: justify; line-height: 1; font-size: 1.2rem; }
          table { border-collapse: collapse; width: 100%; margin-top: 0.5rem; font-size: 1.2rem; page-break-inside: avoid; }
          tr { page-break-inside: avoid; }
          th, td { border: 1px solid #bbb; padding: 4px 8px; font-size: 1.2rem; }
          th { background: #f3f6fa; }
          .document-list { margin-top: 8px; font-size: 1.2rem; }
          .document-list .bn { display: block; font-size: 1.2rem; line-height: 1.2; font-family: ${solaimanLipiBase64 ? "'SolaimanLipi', 'Noto Sans Bengali'" : "'Noto Sans Bengali'"}, sans-serif !important; }
          .signature-row { position: absolute; left: 0; right: 0; bottom: 10px; width: 100%; display: flex; justify-content: space-between; align-items: flex-end; gap: 8px; z-index: 3; height: 85px; box-sizing: border-box; font-size: 13px; }
          .signature-cell { flex: 1 1 0; text-align: center; vertical-align: bottom; min-width: 120px; max-width: 180px; padding: 0 4px; font-size: 1rem; }
          .signature-line { border-top: 1px dotted #222; margin-bottom: 2px; width: 95%; margin-left: auto; margin-right: auto; }
          .signature-label { font-size: 1rem; font-weight: 500; margin-top: 1px; font-family: ${solaimanLipiBase64 ? "'SolaimanLipi', 'Noto Sans Bengali'" : "'Noto Sans Bengali'"}, sans-serif !important; white-space: nowrap; }
          .bottom-info { position: absolute; left: 0; right: 0; bottom: -5px; width: 100%; text-align: center; font-size: 0.9rem; color: #555; background: white; z-index: 3; padding: 4px 0; }
        </style>
      </head>
      <body>
        <div class="page-container">
          ${logoBase64 ? `<div class="watermark"><img src="${logoBase64}" alt="School Watermark" /></div>` : ''}
          ${isPendingStatus ? '<div class="pending-watermark"><span class="pending-watermark-text">PENDING</span></div>' : ''}
          <div class="content-area">
            <div class="header">
              <div class="header-top">
                <div class="monogram">
                  ${logoBase64 ? `<img src="${logoBase64}" alt="School Logo" />` : ''}
                </div>
                <div class="header-center">
                  <div class="school en">${schoolName}</div>
                  <div class="addr en">${schoolAddr}</div>
                  <div class="web en">${schoolWeb}</div>
                  <div class="title-row en">${program.pdf.title(titleYear)}</div>
                </div>
                <div class="passport-photo">
                  ${_studentPhotoBase64 ? `<img src="${_studentPhotoBase64}" alt="Student Photo" />` : '<div class="passport-placeholder">Student<br/>Photo</div>'}
                </div>
              </div>
            </div>
            <div class="section-row en">Section: <span class="en">${section}</span>, Roll No: <span class="en">${roll}</span>, Religion: <span class="en">${religion}</span></div>
            <table><tbody>${tableRows}</tbody></table>
            <br />
            ${sectionInstructions ? `<div class="instructions-section"><div class="instructions-content">${wrapBnEn(sectionInstructions)}</div></div>` : ''}
            <div class="footer">
              <div class="note" style="display: flex; align-items: flex-start; gap: 12px;">
                <div class="document-list" style="flex: 1;">
                  <span class="bn"><b>${program.pdf.documentsHeaderBn}</b></span>
                  ${
                    attachmentInstructions
                      ? attachmentInstructions
                          .split(/\r?\n|\r/)
                          .map((line: string) =>
                            line ? `<span class="bn">${handleList(line)}</span>` : '',
                          )
                          .filter(Boolean)
                          .join('')
                      : ''
                  }
                </div>
                <div class="qr-code" style="flex-shrink: 0; margin-top: 0;">${qrCodeBase64 ? `<img src="${qrCodeBase64}" alt="QR Code" />` : '<div class="qr-placeholder">QR<br/>Unavailable</div>'}</div>
              </div>
            </div>
          </div>
          <div class="signature-row bn" style="gap: 8px; padding-bottom: 12px;">
            <div class="signature-cell" style="flex: 1; text-align: center; min-width: 140px;"><div class="signature-line"></div><div class="signature-label bn" style="font-size: 0.9rem;">ছাত্রের স্বাক্ষর</div></div>
            <div class="signature-cell" style="flex: 1; text-align: center; min-width: 140px;"><div class="signature-line"></div><div class="signature-label bn" style="font-size: 0.9rem;">পিতা/মাতা/বৈধ অভিভাবকের স্বাক্ষর</div></div>
            <div class="signature-cell" style="flex: 1; text-align: center; min-width: 140px;"><div class="signature-line"></div><div class="signature-label bn" style="font-size: 0.9rem;">দায়িত্বপ্রাপ্ত শিক্ষকের স্বাক্ষর, তারিখ ও সিল</div></div>
          </div>
          <div class="bottom-info en">${school.phone ? `Emergency Contact: ${school.phone} | ` : ''}Generated: ${currentDateTime}</div>
        </div>
      </body>
      </html>
    `;

    if (isHtmlPreview) {
      return { html };
    }

    const browser = await puppeteer.launch({
      headless: true,
      args: [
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
      ],
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH,
    });

    const page = await browser.newPage();
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
    );
    await page.setExtraHTTPHeaders({
      'Accept-Charset': 'utf-8',
      'Accept-Language': 'bn-BD,bn;q=0.9,en;q=0.8',
    });

    await page.setContent(html, {
      waitUntil: isLivePreview ? ['domcontentloaded'] : ['load', 'domcontentloaded'],
    });

    await page.evaluate((quickPreview) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      let node;
      while ((node = walker.nextNode())) {
        if (node.nodeValue) node.nodeValue = node.nodeValue.normalize('NFC');
      }
      return new Promise((resolve) => {
        const fallbackDelay = quickPreview ? 80 : 1000;
        const fontDelay = quickPreview ? 120 : 500;
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(() => setTimeout(resolve, fontDelay));
        } else {
          setTimeout(resolve, fallbackDelay);
        }
      });
    }, isLivePreview);

    const pdfBuffer = await page.pdf({
      format: 'a4',
      printBackground: true,
      margin: { top: 24, bottom: 24, left: 24, right: 24 },
      preferCSSPageSize: true,
      pageRanges: '1',
    });

    await browser.close();

    return { pdfBuffer: Buffer.from(pdfBuffer) };
  }
}

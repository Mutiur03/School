import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import sharp from 'sharp';

/** Testimonial certificate (student part + office copy) as an A4 PDF. */
export async function generatePDF(data: {
  school_name: string;
  school_location: string;
  school_website: string;
  school_codes?: string;
  is_gov?: boolean;
  logoBuffer?: Buffer | null;
  name: string;
  father_name: string;
  mother_name: string;
  roll: number | string;
  class: number | string;
  section: string;
  session: number | string;
  dob: string;
  student_id: string;
  id: number;
  imageKey?: string | null;
  address?: { title: string; value: string }[] | null;
}): Promise<{ pdfBuffer: Buffer; studentName: string }> {
  const classNames: Record<number, string> = {
    1: 'One',
    2: 'Two',
    3: 'Three',
    4: 'Four',
    5: 'Five',
    6: 'Six',
    7: 'Seven',
    8: 'Eight',
    9: 'Nine',
    10: 'Ten',
  };
  const classStr = classNames[Number(data.class)] || String(data.class);
  const dhakaDate = () => new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka' });

  const addressStr = data.address
    ? data.address.map((a) => `${a.title} ${a.value}`).join(', ')
    : 'N/A';
  const qrText = `Name: ${data.name}\nClass: ${classStr}\nSection: ${data.section}\nRoll: ${data.roll}\nAddress: ${addressStr}\nSession: ${data.session}\nSchool: ${data.school_name}`;
  const qrDataUrl = await QRCode.toDataURL(qrText, {
    margin: 1,
    width: 200,
  }).catch(() => null);

  let logoBuffer: Buffer | null = null;
  if (data.logoBuffer) {
    try {
      logoBuffer = await sharp(data.logoBuffer).grayscale().toBuffer();
    } catch (e) {
      console.error('Failed to process watermark logo with sharp:', e);
    }
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve({ pdfBuffer: Buffer.concat(chunks), studentName: data.name }));
    doc.on('error', reject);

    const W = doc.page.width;
    const M = 40;
    const studentPartHeight = 504;

    let y = M - 5;
    const contentWidth = W - M * 2;
    doc.font('Times-Roman').fontSize(12).fillColor('#000000');
    if (data.is_gov) {
      doc.text("Government of the People's Republic of Bangladesh", M, y, {
        align: 'center',
        width: contentWidth,
      });
      y += 20;
    }

    doc.fontSize(14).text('The office of the Headmaster', M, y, {
      align: 'center',
      width: contentWidth,
    });

    y += 26;

    let schoolNameFontSize = 24;
    doc.font('Times-Bold').fontSize(schoolNameFontSize);
    const maxSchoolNameWidth = contentWidth;
    while (doc.widthOfString(data.school_name) > maxSchoolNameWidth && schoolNameFontSize > 10) {
      schoolNameFontSize -= 1;
      doc.fontSize(schoolNameFontSize);
    }

    doc.text(data.school_name, M, y, { align: 'center', width: contentWidth });

    y += Math.max(schoolNameFontSize + 6, 26);
    doc.font('Times-Roman');
    for (const [line, size] of [
      [data.school_location, 14],
      [data.school_website, 13],
      [data.school_codes, 13],
    ] as const) {
      if (!line) continue;
      doc.fontSize(size).text(line, M, y, { align: 'center', width: contentWidth });
      y += 20;
    }

    y += 6;

    const dividerY = y;
    doc.moveTo(0, y).lineTo(W, y).lineWidth(2).stroke('#000000');
    doc
      .moveTo(0, y + 3)
      .lineTo(W, y + 3)
      .lineWidth(1)
      .stroke('#000000');

    const textX = M + 20;
    const textWidth = W - (M + 20) * 2;

    y += 12;

    doc.font('Times-Bold').fontSize(10).fillColor('#000000');
    doc.text('Memo No:', textX, y);
    doc.text(dhakaDate(), textX, y, { align: 'right', width: textWidth });

    try {
      doc.save();
      doc.opacity(0.15);
      const watermarkWidth = 250;
      const centerY = (dividerY + studentPartHeight) / 2;
      if (logoBuffer) {
        doc.image(logoBuffer, W / 2 - watermarkWidth / 2, centerY - 150, {
          width: watermarkWidth,
        });
      }
      doc.restore();
    } catch {
      // Optional watermark; skip when logo asset is unavailable.
    }

    y += 25;

    doc
      .font('Times-Bold')
      .fontSize(22)
      .text('Certificate', M, y, { align: 'center', width: contentWidth });

    y += 35;

    const bodyFont = 'Times-Roman';
    const bodyFontBold = 'Times-Bold';
    const bodySize = 12;

    const fragments = [
      { text: 'This is to certify that', font: bodyFont },
      { text: data.name, font: bodyFontBold },
      { text: 'son of', font: bodyFont },
      { text: data.father_name, font: bodyFontBold },
      { text: 'and', font: bodyFont },
      { text: data.mother_name, font: bodyFontBold },
    ];
    if (data.address && data.address.length > 0) {
      fragments.push({ text: 'of', font: bodyFont });
      data.address.forEach((addrPart, index) => {
        fragments.push({ text: addrPart.title, font: bodyFont });
        const valText = index < data.address!.length - 1 ? addrPart.value + ',' : addrPart.value;
        fragments.push({ text: valText, font: bodyFontBold });
      });
    }
    fragments.push({ text: 'is a student of class', font: bodyFont });
    fragments.push({ text: classStr + ',', font: bodyFontBold });
    fragments.push({ text: 'section', font: bodyFont });
    fragments.push({ text: data.section, font: bodyFontBold });
    fragments.push({
      text: 'of this school. According to the information of school, his date of birth is',
      font: bodyFont,
    });
    fragments.push({ text: data.dob + '.', font: bodyFontBold });

    const tokens: { text: string; font: string }[] = [];
    fragments.forEach((frag) => {
      const words = frag.text.split(/(\s+)/);
      words.forEach((w) => {
        if (w.trim().length > 0) tokens.push({ text: w.trim(), font: frag.font });
      });
    });

    let currentLine: { text: string; font: string; width: number }[] = [];
    let currentLineWidth = 0;

    doc.font(bodyFont).fontSize(bodySize).fillColor('#000000');
    const defaultSpaceWidth = doc.widthOfString(' ');

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      doc.font(token.font);
      const w = doc.widthOfString(token.text);

      const spaceToAdd = currentLine.length === 0 ? 0 : defaultSpaceWidth;

      if (currentLineWidth + spaceToAdd + w > textWidth && currentLine.length > 0) {
        const totalWordsWidth = currentLine.reduce((sum, t) => sum + t.width, 0);
        const spaceWidth =
          currentLine.length > 1 ? (textWidth - totalWordsWidth) / (currentLine.length - 1) : 0;

        let curX = textX;
        currentLine.forEach((t) => {
          doc.font(t.font).text(t.text, curX, y);
          curX += t.width + spaceWidth;
        });

        y += doc.currentLineHeight() + 3;
        currentLine = [{ text: token.text, font: token.font, width: w }];
        currentLineWidth = w;
      } else {
        currentLine.push({ text: token.text, font: token.font, width: w });
        currentLineWidth += spaceToAdd + w;
      }
    }

    if (currentLine.length > 0) {
      let curX = textX;
      currentLine.forEach((t) => {
        doc.font(t.font).text(t.text, curX, y);
        curX += t.width + defaultSpaceWidth;
      });
      doc.font(bodyFont);
      y += doc.currentLineHeight() + 3;
    }
    doc.y = y - 3; // Align PDFKit's internal cursor with our final custom Y

    y = doc.y + 6;
    doc
      .font(bodyFont)
      .text(
        'To the best of my knowledge, his behavior is satisfactory. I do not know that he is involved in any kind of activities against the discipline of this school or the state.',
        textX,
        y,
        { width: textWidth, lineGap: 1.5, align: 'justify' },
      );

    y = doc.y + 6;
    doc.font(bodyFont).text('I wish his all success in life.', textX, y, {
      width: textWidth,
      lineGap: 1.5,
      align: 'left',
    });

    const verifiedLineY = studentPartHeight - 75;
    const verifiedLineWidth = 50;
    const verifiedLineStartX = (W - verifiedLineWidth) / 2;
    const verifiedLabelY = verifiedLineY + 6;

    doc
      .moveTo(verifiedLineStartX, verifiedLineY)
      .lineTo(verifiedLineStartX + verifiedLineWidth, verifiedLineY)
      .lineWidth(1)
      .dash(2, { space: 2 })
      .stroke('#000000')
      .undash();
    doc
      .font('Times-Roman')
      .fontSize(11)
      .fillColor('#000000')
      .text('Verified by', verifiedLineStartX, verifiedLabelY, {
        width: verifiedLineWidth,
        align: 'center',
      });

    if (qrDataUrl) {
      doc.image(qrDataUrl, M + 15, studentPartHeight - 110, { width: 75 });
    }

    doc
      .moveTo(M + 15, studentPartHeight)
      .lineTo(W - M - 15, studentPartHeight)
      .lineWidth(1)
      .dash(2, { space: 2 })
      .stroke('#666666')
      .undash();
    doc.fillColor('#000000');

    const receiptTop = studentPartHeight + 25;
    y = receiptTop + 8;
    doc
      .font('Times-Bold')
      .fontSize(14)
      .fillColor('#000000')
      .text(data.school_name, M, y, { align: 'center', width: contentWidth });
    y += 18;
    doc.font('Times-Roman').fontSize(11).text(data.school_location, M, y, {
      align: 'center',
      width: contentWidth,
    });

    y += 28;
    doc.font('Times-Bold').fontSize(12).text('Office Copy (Receipt / Acknowledgement)', M, y, {
      align: 'center',
      width: contentWidth,
    });

    y += 20;
    doc
      .font('Times-Bold')
      .fontSize(9)
      .text('Memo No:', M + 15, y);

    y += 18;
    doc.text(`Date: ${dhakaDate()}`, M + 15, y);

    y += 18;
    doc.font('Times-Roman').fontSize(10);
    doc.text('Name: ', M + 15, y, { continued: true });
    doc.font('Times-Bold').text(data.name);
    y += 16;
    doc.font('Times-Roman').text("Father's Name: ", M + 15, y, { continued: true });
    doc.font('Times-Bold').text(data.father_name);
    y += 16;
    doc.font('Times-Roman').text("Mother's Name: ", M + 15, y, { continued: true });
    doc.font('Times-Bold').text(data.mother_name);

    y += 16;
    doc.font('Times-Roman').text('Class: ', M + 15, y, { continued: true });
    doc.font('Times-Bold').text(`${classStr} (${data.class})`, { continued: true });
    doc.font('Times-Roman').text(' | Section: ', { continued: true });
    doc.font('Times-Bold').text(data.section, { continued: true });
    doc.font('Times-Roman').text(' | Roll: ', { continued: true });
    doc.font('Times-Bold').text(String(data.roll));
    y += 16;
    doc.font('Times-Roman').text('Date of Birth: ', M + 15, y, { continued: true });
    doc.font('Times-Bold').text(data.dob);

    y += 16;
    const labelWidth = 260;
    const rightX = W - M - labelWidth - 15;
    doc.font('Times-Roman').fontSize(10);
    doc.text('Received by: ...........................................', rightX, y, {
      width: labelWidth,
      align: 'right',
    });
    y += 18;
    doc.text('Mobile: ...........................................', rightX, y, {
      width: labelWidth,
      align: 'right',
    });

    doc.end();
  });
}

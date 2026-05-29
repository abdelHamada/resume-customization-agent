import { Document, Packer, Paragraph, TextRun } from 'docx';
import PDFDocument from 'pdfkit';

export async function createDocx(text) {
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: textToParagraphs(text)
      }
    ]
  });
  return Packer.toBuffer(doc);
}

export function createPdf(text) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 54, size: 'LETTER' });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.font('Helvetica').fontSize(10);
    text.split('\n').forEach((line) => {
      const trimmed = line.trimEnd();
      if (isHeading(trimmed)) {
        doc.moveDown(0.35).font('Helvetica-Bold').fontSize(12).text(trimmed);
        doc.font('Helvetica').fontSize(10);
      } else {
        doc.text(trimmed || ' ', { lineGap: 2 });
      }
    });
    doc.end();
  });
}

function textToParagraphs(text) {
  return text.split('\n').map((line) => {
    const heading = isHeading(line.trim());
    return new Paragraph({
      spacing: { after: heading ? 120 : 80 },
      children: [
        new TextRun({
          text: line || ' ',
          bold: heading,
          size: heading ? 24 : 20
        })
      ]
    });
  });
}

function isHeading(line) {
  return Boolean(line) && line.length < 48 && line === line.toUpperCase();
}

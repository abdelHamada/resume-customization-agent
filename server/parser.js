import fs from 'node:fs/promises';
import path from 'node:path';
import mammoth from 'mammoth';
import pdf from 'pdf-parse/lib/pdf-parse.js';

export async function extractResumeText(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  const buffer = await fs.readFile(file.path);

  if (extension === '.txt') {
    return buffer.toString('utf8').trim();
  }

  if (extension === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    return result.value.trim();
  }

  if (extension === '.pdf') {
    const result = await pdf(buffer);
    return result.text.trim();
  }

  throw new Error('Unsupported file type. Upload a PDF, DOCX, or TXT resume.');
}

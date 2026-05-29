import fs from 'node:fs/promises';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { analyzeResume, customizeResume } from './agent.js';
import { createVersion, getMasterResume, getVersion, initDb, listVersions, saveMasterResume, updateVersion } from './db.js';
import { createDocx, createPdf } from './exporters.js';
import { extractResumeText } from './parser.js';
import { loadEnvFile } from './env.js';

loadEnvFile();

const app = express();
const port = process.env.PORT || 8787;
const upload = multer({
  dest: 'server/uploads',
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.pdf', '.docx', '.txt'];
    cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
  }
});

app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiEnabled: Boolean(process.env.OPENAI_API_KEY),
    aiProvider: process.env.OPENAI_BASE_URL?.includes('openrouter') ? 'OpenRouter' : 'OpenAI',
    model: process.env.OPENAI_MODEL || defaultAiModel()
  });
});

app.post('/api/resume/upload', upload.single('resume'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Upload a PDF, DOCX, or TXT file.' });
    const text = await extractResumeText(req.file);
    if (!text || text.length < 40) return res.status(400).json({ error: 'Could not extract enough resume text.' });
    saveMasterResume({
      fileName: req.file.originalname,
      fileType: path.extname(req.file.originalname).toLowerCase().replace('.', ''),
      text
    });
    await fs.unlink(req.file.path).catch(() => {});
    res.json({ fileName: req.file.originalname, text, updatedAt: new Date().toISOString() });
  } catch (error) {
    next(error);
  }
});

app.get('/api/resume/master', (_req, res) => {
  const resume = getMasterResume();
  res.json({ resume });
});

app.post('/api/analyze', async (req, res, next) => {
  try {
    const master = getMasterResume();
    if (!master) return res.status(400).json({ error: 'Upload a master resume first.' });
    if (!req.body.jobDescription) return res.status(400).json({ error: 'Paste a job description first.' });
    const analysis = await analyzeResume({ resumeText: master.text, jobDescription: req.body.jobDescription });
    res.json({ analysis });
  } catch (error) {
    next(error);
  }
});

app.post('/api/customize', async (req, res, next) => {
  try {
    const master = getMasterResume();
    if (!master) return res.status(400).json({ error: 'Upload a master resume first.' });
    const { jobDescription, mode = 'balanced', notes = '' } = req.body;
    if (!jobDescription) return res.status(400).json({ error: 'Paste a job description first.' });

    const result = await customizeResume({ resumeText: master.text, jobDescription, mode });
    const id = createVersion({
      jobTitle: result.analysis.extractedJob.jobTitle,
      companyName: result.analysis.extractedJob.companyName,
      matchScore: result.analysis.matchScore,
      notes,
      jobDescription,
      analysis: result.analysis,
      customizedResume: result.customizedResume,
      coverLetter: result.coverLetter
    });

    res.json({ id, ...result });
  } catch (error) {
    next(error);
  }
});

app.get('/api/versions', (_req, res) => {
  res.json({ versions: listVersions() });
});

app.get('/api/versions/:id', (req, res) => {
  const version = getVersion(Number(req.params.id));
  if (!version) return res.status(404).json({ error: 'Version not found.' });
  res.json({ version });
});

app.put('/api/versions/:id', (req, res) => {
  const version = updateVersion(Number(req.params.id), req.body);
  if (!version) return res.status(404).json({ error: 'Version not found.' });
  res.json({ version });
});

app.get('/api/versions/:id/export', async (req, res, next) => {
  try {
    const version = getVersion(Number(req.params.id));
    if (!version) return res.status(404).json({ error: 'Version not found.' });
    const type = req.query.type === 'cover' ? 'cover' : 'resume';
    const format = ['txt', 'pdf', 'docx'].includes(req.query.format) ? req.query.format : 'txt';
    const text = type === 'cover' ? version.cover_letter : version.customized_resume;
    const slug = `${version.company_name}-${version.job_title}-${type}`.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();

    if (format === 'txt') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.txt"`);
      return res.send(text);
    }

    if (format === 'docx') {
      const buffer = await createDocx(text);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.docx"`);
      return res.send(buffer);
    }

    const buffer = await createPdf(text);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}.pdf"`);
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: error.message || 'Something went wrong.' });
});

await initDb();
app.listen(port, () => {
  console.log(`Resume Customization Agent API running on http://127.0.0.1:${port}`);
});

function defaultAiModel() {
  return process.env.OPENAI_BASE_URL?.includes('openrouter') ? 'openai/gpt-4.1-mini' : 'gpt-4.1-mini';
}

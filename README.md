# Resume Customization Agent

AI-powered web app for tailoring a master resume to a pasted job description while keeping all claims grounded in the original resume.

## Features

- Upload a master resume as PDF, DOCX, or TXT
- Extract and store resume text locally in SQLite
- Paste a job description and extract role details, skills, tools, education, certifications, and ATS keywords
- Generate ATS match score, strong matches, missing keywords, weak areas, and recommended changes
- Rewrite a complete brand-new resume from the old text
- Edit the original-to-improved resume side by side
- Generate and edit a tailored cover letter
- Export resume or cover letter as TXT, DOCX, or PDF
- Track saved versions by job title, company, date, score, and notes
- Supports OpenAI-compatible APIs, including OpenRouter

## Tech Stack

- React + Vite frontend
- Express backend
- SQL.js SQLite database
- OpenAI SDK with configurable base URL
- Mammoth for DOCX parsing
- pdf-parse for PDF parsing
- docx and PDFKit for exports

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

For OpenRouter:

```env
OPENAI_API_KEY=your_openrouter_key
OPENAI_BASE_URL=https://openrouter.ai/api/v1
OPENAI_MODEL=openai/gpt-4.1-mini
OPENAI_MAX_TOKENS=6000
PORT=8787
```

The app runs at `http://127.0.0.1:5173` and the API runs at `http://127.0.0.1:8787`.

## Safety Rules

The AI prompt is designed to avoid fabricating jobs, degrees, companies, certifications, tools, metrics, or expert-level claims. Missing requirements are shown as gaps or recommendations, not inserted as false resume content.

import OpenAI from 'openai';

const SKILL_WORDS = [
  'active directory', 'aws', 'azure', 'biomedical', 'c', 'c++', 'compliance',
  'customer support', 'cybersecurity', 'documentation', 'endpoint', 'excel',
  'fastapi', 'firewall', 'gcp', 'hipaa', 'incident response', 'iso 13485',
  'itil', 'javascript', 'jira', 'linux', 'medical device', 'microsoft 365',
  'networking', 'nist', 'python', 'quality assurance', 'risk assessment',
  'servicenow', 'siem', 'sql', 'technical support', 'troubleshooting',
  'validation', 'vpn', 'windows'
];

const ACTION_VERBS = [
  'Administered', 'Analysed', 'Built', 'Coordinated', 'Delivered',
  'Documented', 'Improved', 'Investigated', 'Maintained', 'Monitored',
  'Resolved', 'Supported', 'Tested', 'Validated'
];

export async function analyzeResume({ resumeText, jobDescription }) {
  const extracted = extractJobDetails(jobDescription);
  const resumeTokens = tokenSet(resumeText);
  const jdKeywords = unique([
    ...extractKeywords(jobDescription, 36),
    ...extracted.requiredSkills,
    ...extracted.preferredSkills,
    ...extracted.toolsTechnologies,
    ...extracted.certifications
  ]);

  const matching = jdKeywords.filter((keyword) => includesConcept(resumeText, keyword));
  const missing = jdKeywords.filter((keyword) => !includesConcept(resumeText, keyword));
  const resumeSignal = extractKeywords(resumeText, 45);
  const overlapScore = jdKeywords.length ? Math.round((matching.length / jdKeywords.length) * 72) : 45;
  const densityBonus = Math.min(18, Math.round(commonCount(resumeTokens, tokenSet(jobDescription)) * 1.3));
  const structureBonus = hasResumeSections(resumeText) ? 10 : 4;
  const score = clamp(overlapScore + densityBonus + structureBonus, 0, 100);

  return {
    extractedJob: extracted,
    matchScore: score,
    missingKeywords: missing.slice(0, 18),
    strongMatchingSkills: matching.slice(0, 18),
    weakAreas: buildWeakAreas(extracted, missing),
    recommendedChanges: buildRecommendations(extracted, matching, missing),
    keywordDensity: keywordDensity(jobDescription, resumeText),
    resumeSignal
  };
}

export async function customizeResume({ resumeText, jobDescription, mode = 'balanced' }) {
  const baseAnalysis = await analyzeResume({ resumeText, jobDescription });
  if (process.env.OPENAI_API_KEY) {
    const aiResult = await customizeWithOpenAI({ resumeText, jobDescription, mode, analysis: baseAnalysis });
    return normalizeAiResult(aiResult, baseAnalysis, resumeText, jobDescription);
  }
  return heuristicCustomization({ resumeText, jobDescription, mode, analysis: baseAnalysis });
}

async function customizeWithOpenAI({ resumeText, jobDescription, mode, analysis }) {
  const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL || undefined,
    defaultHeaders: process.env.OPENAI_BASE_URL?.includes('openrouter')
      ? {
          'HTTP-Referer': 'http://127.0.0.1:5173',
          'X-Title': 'Resume Customization Agent'
        }
      : undefined
  });
  const prompt = `
You are a resume customization agent for Canadian IT, cybersecurity, biomedical engineering, medical device, and technical support roles.

Rules:
- Never fabricate jobs, employers, degrees, certifications, tools, metrics, dates, or credentials.
- Do not claim expert-level skill unless the master resume clearly supports it.
- Improve wording, alignment, section order, and truthful keyword usage.
- Use Canadian spelling where appropriate.
- Keep formatting ATS-friendly: plain text, no tables, no columns, no graphics.
- Rewrite the old resume into a complete brand-new resume, not a commentary or appended copy.
- Keep the resume concise and ideally one page unless the resume already requires more detail.
- If a requirement is missing, mention it only in recommendations, not as a claimed resume skill.
- Prefer strong action verbs and measured impact only when a number is already present or can be phrased without inventing a metric.
- Tailoring mode: ${mode}.

Return strict JSON with keys:
{
  "analysis": {
    "matchScore": number,
    "missingKeywords": string[],
    "strongMatchingSkills": string[],
    "weakAreas": string[],
    "recommendedChanges": string[],
    "changedSections": [{"section": string, "summary": string}],
    "bulletSuggestions": string[]
  },
  "customizedResume": "complete brand-new plain text resume rewritten from the master resume",
  "coverLetter": "plain text cover letter under one page"
}

Master resume:
${resumeText}

Job description:
${jobDescription}

Initial extraction and matching:
${JSON.stringify(analysis)}
`;

  const response = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || defaultAiModel(),
    messages: [
      { role: 'system', content: 'Return only valid JSON. Be truthful and conservative.' },
      { role: 'user', content: prompt }
    ],
    temperature: 0.35,
    max_tokens: Number(process.env.OPENAI_MAX_TOKENS || 6000)
  });

  return parseJson(response.choices[0]?.message?.content || '{}');
}

function heuristicCustomization({ resumeText, jobDescription, mode, analysis }) {
  const roleFocus = inferRoleFocus(jobDescription, mode);
  const resumeLines = resumeText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const contactBlock = resumeLines.slice(0, Math.min(4, resumeLines.length)).join('\n');
  const topSkills = unique([
    ...analysis.strongMatchingSkills,
    ...analysis.extractedJob.requiredSkills.filter((skill) => includesConcept(resumeText, skill))
  ]).slice(0, 14);
  const bullets = selectRelevantBullets(resumeLines, jobDescription);

  const summary = [
    `${roleFocus} professional with background aligned to ${analysis.extractedJob.jobTitle || 'the target role'}.`,
    topSkills.length
      ? `Brings practical experience across ${topSkills.slice(0, 7).join(', ')}.`
      : 'Brings practical experience from the master resume with clear documentation and problem-solving strengths.',
    'Known for careful troubleshooting, clear communication, and truthful, ATS-readable documentation.'
  ].join(' ');

  const education = extractEducationBlock(resumeLines);
  const projectLines = extractProjectLines(resumeLines, jobDescription);
  const customizedResume = [
    contactBlock,
    '',
    'PROFESSIONAL SUMMARY',
    tuneForMode(summary, mode),
    '',
    'CORE SKILLS',
    formatSkillList(topSkills.length ? topSkills : analysis.resumeSignal.slice(0, 12)),
    '',
    'TARGETED EXPERIENCE HIGHLIGHTS',
    ...bullets.map((bullet, index) => improveBullet(bullet, index, mode)),
    '',
    'PROJECTS',
    ...(projectLines.length ? projectLines.map((line, index) => improveBullet(line, index + 4, mode)) : ['Relevant projects from the master resume can be edited here if applicable.']),
    '',
    'EDUCATION',
    education || 'Education details from the master resume can be edited here.'
  ].join('\n');

  const coverLetter = buildCoverLetter({ analysis, roleFocus, topSkills });

  return {
    analysis: {
      ...analysis,
      changedSections: [
        { section: 'Professional Summary', summary: 'Rewritten from the old resume to target the job description.' },
        { section: 'Core Skills', summary: 'Reordered around skills that appear in both the job description and master resume.' },
        { section: 'Experience Highlights', summary: 'Converted relevant old resume lines into stronger ATS-friendly bullets.' },
        { section: 'Projects and Education', summary: 'Carried forward only information already present in the master resume.' }
      ],
      bulletSuggestions: bullets.slice(0, 6).map((bullet, index) => improveBullet(bullet, index, mode))
    },
    customizedResume,
    coverLetter
  };
}

function extractJobDetails(text) {
  const lower = text.toLowerCase();
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const inlineRole = text.match(/^\s*([A-Za-z0-9+#/()&,\s-]{3,80}?)\s+at\s+([A-Za-z0-9&.,\s-]{2,80})(?:[.\n]|$)/i);
  const titleLine = lines.find((line) => /(engineer|analyst|specialist|technician|support|developer|administrator|consultant|manager)/i.test(line));
  const companyLine = lines.find((line) => /company|about us|at\s+[A-Z][\w\s&.-]+/.test(line));

  const requiredSkills = conceptsFromSection(text, ['required', 'requirements', 'must have', 'qualifications']);
  const preferredSkills = conceptsFromSection(text, ['preferred', 'nice to have', 'asset', 'plus']);
  const toolsTechnologies = SKILL_WORDS.filter((skill) => lower.includes(skill));
  const certifications = extractCertifications(text);
  const educationRequirements = lines
    .filter((line) => /(degree|diploma|bachelor|master|college|university|education)/i.test(line))
    .slice(0, 5);

  return {
    jobTitle: normalizePhrase(inlineRole?.[1] || cleanTitle(titleLine) || 'Target Role'),
    companyName: normalizePhrase(inlineRole?.[2] || cleanCompany(companyLine) || 'Target Company'),
    requiredSkills: unique(requiredSkills).slice(0, 16),
    preferredSkills: unique(preferredSkills).slice(0, 14),
    educationRequirements,
    certifications,
    toolsTechnologies: unique(toolsTechnologies).slice(0, 18),
    atsKeywords: extractKeywords(text, 28)
  };
}

function conceptsFromSection(text, hints) {
  const lowerHints = hints.map((hint) => hint.toLowerCase());
  const lines = text.split(/\r?\n/);
  const selected = [];
  let active = false;
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lowerHints.some((hint) => lower.includes(hint))) active = true;
    if (active) {
      selected.push(...extractKeywords(line, 12));
      if (selected.length > 30) break;
    }
    if (active && /^([A-Z][A-Za-z ]{2,}:)$/.test(line.trim())) active = false;
  }
  return selected;
}

function extractCertifications(text) {
  const matches = text.match(/\b(Security\+|Network\+|A\+|CISSP|CCNA|ITIL|PMP|CEH|GSEC|Azure Fundamentals|AZ-900|AWS Certified|ISO 13485)\b/gi) || [];
  return unique(matches.map(normalizePhrase));
}

function extractKeywords(text, limit = 24) {
  const lower = text.toLowerCase();
  const known = SKILL_WORDS.filter((skill) => lower.includes(skill));
  const phrases = text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 3 && !STOP_WORDS.has(word))
    .reduce((map, word) => map.set(word, (map.get(word) || 0) + 1), new Map());

  const ranked = [...phrases.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word);

  return unique([...known, ...ranked]).slice(0, limit).map(normalizePhrase);
}

function selectRelevantBullets(lines, jobDescription) {
  const jobTokens = tokenSet(jobDescription);
  const scored = lines
    .filter((line) => line.length > 24)
    .map((line) => ({
      line,
      score: commonCount(tokenSet(line), jobTokens) + (/[0-9%]/.test(line) ? 2 : 0)
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 7)
    .map(({ line }) => line.replace(/^[•*-]\s*/, ''));

  return scored.length ? scored : lines.slice(4, 10);
}

function improveBullet(bullet, index, mode) {
  const verb = ACTION_VERBS[index % ACTION_VERBS.length];
  const clean = bullet.replace(/^[A-Z][a-z]+ed\s+/i, '').replace(/\.$/, '');
  const concise = `${verb} ${clean}.`;
  if (mode === 'more concise') return concise.replace(/\s+to\s+/g, ' for ');
  if (mode === 'more technical' || mode === 'cybersecurity version') return concise.replace(/\.$/, ', emphasizing technical accuracy, documentation, and risk-aware execution.');
  if (mode === 'more biomedical focused' || mode === 'biomedical engineering version') return concise.replace(/\.$/, ', with attention to regulated environments, quality, and user safety.');
  return concise;
}

function extractEducationBlock(lines) {
  const start = lines.findIndex((line) => /^education\b/i.test(line));
  if (start === -1) return '';
  const block = [];
  for (const line of lines.slice(start + 1)) {
    if (/^(experience|projects|skills|certifications|summary)\b/i.test(line)) break;
    block.push(line);
  }
  return block.slice(0, 6).join('\n');
}

function extractProjectLines(lines, jobDescription) {
  const projectStart = lines.findIndex((line) => /^projects?\b/i.test(line) || /project/i.test(line));
  const candidates = projectStart >= 0 ? lines.slice(projectStart, projectStart + 10) : lines.filter((line) => /project|built|created|developed|analysed|analyzed|prototype|validated/i.test(line));
  return selectRelevantBullets(candidates, jobDescription).slice(0, 5);
}

function buildCoverLetter({ analysis, roleFocus, topSkills }) {
  const jobTitle = analysis.extractedJob.jobTitle;
  const company = analysis.extractedJob.companyName;
  const skills = topSkills.slice(0, 6).join(', ') || 'the relevant skills reflected in my resume';
  return [
    `Dear Hiring Manager,`,
    '',
    `I am writing to express my interest in the ${jobTitle} role at ${company}. My background aligns with this opportunity through hands-on experience in ${skills}, along with a careful approach to troubleshooting, documentation, and stakeholder support.`,
    '',
    `What stands out to me about this role is the need for someone who can connect technical detail with practical execution. The customized resume highlights the strongest matches from my existing experience while keeping every claim grounded in my actual background.`,
    '',
    `I would welcome the opportunity to discuss how my ${roleFocus.toLowerCase()} background can support your team. Thank you for your time and consideration.`,
    '',
    `Sincerely,`,
    `Your Name`
  ].join('\n');
}

function buildWeakAreas(extracted, missing) {
  const weak = [];
  if (missing.length) weak.push(`Missing or underused keywords: ${missing.slice(0, 8).join(', ')}`);
  if (extracted.certifications.length) weak.push('Confirm certifications are present in the master resume before adding them.');
  if (extracted.educationRequirements.length) weak.push('Education requirements should be matched only to existing degrees or diplomas.');
  return weak.length ? weak : ['No major weak area detected from keyword overlap. Review responsibilities for exact fit.'];
}

function buildRecommendations(extracted, matching, missing) {
  return [
    `Move strongest matching skills near the top: ${matching.slice(0, 8).join(', ') || 'use the skills already present in your resume'}.`,
    `Add truthful wording for missing ATS terms only where your resume supports them: ${missing.slice(0, 8).join(', ') || 'none obvious'}.`,
    `Align the summary toward ${extracted.jobTitle}.`,
    'Use plain headings, simple bullets, and no tables or columns.',
    'Do not add certifications, employers, degrees, or tools unless they already exist in the master resume.'
  ];
}

function keywordDensity(jobDescription, resumeText) {
  const keywords = extractKeywords(jobDescription, 18);
  return keywords.map((keyword) => {
    const regex = new RegExp(escapeRegExp(keyword), 'gi');
    const resumeCount = (resumeText.match(regex) || []).length;
    const jdCount = (jobDescription.match(regex) || []).length;
    return { keyword, resumeCount, jdCount };
  });
}

function normalizeAiResult(result, fallbackAnalysis, resumeText, jobDescription) {
  const analysis = {
    ...fallbackAnalysis,
    ...(result.analysis || {}),
    extractedJob: fallbackAnalysis.extractedJob
  };
  return {
    analysis,
    customizedResume: result.customizedResume || resumeText,
    coverLetter: result.coverLetter || buildCoverLetter({
      analysis,
      roleFocus: inferRoleFocus(jobDescription, 'balanced'),
      topSkills: fallbackAnalysis.strongMatchingSkills
    })
  };
}

function parseJson(content) {
  const trimmed = content.trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
  return JSON.parse(trimmed);
}

function inferRoleFocus(text, mode) {
  const lower = `${text} ${mode}`.toLowerCase();
  if (lower.includes('biomedical') || lower.includes('medical device')) return 'Biomedical engineering and medical device';
  if (lower.includes('cyber') || lower.includes('siem') || lower.includes('security')) return 'Cybersecurity and IT operations';
  if (lower.includes('support') || lower.includes('help desk')) return 'Technical support and service delivery';
  return 'Technical';
}

function tuneForMode(summary, mode) {
  if (mode === 'more concise') return summary.split('. ').slice(0, 2).join('. ');
  if (mode === 'more technical') return `${summary} Emphasizes technical depth, tooling, and structured problem resolution.`;
  if (mode === 'more biomedical focused') return `${summary} Emphasizes biomedical context, quality practices, and regulated documentation.`;
  if (mode === 'cybersecurity version') return `${summary} Emphasizes monitoring, risk reduction, access control, and incident-aware support.`;
  if (mode === 'biomedical engineering version') return `${summary} Emphasizes medical technology, validation, quality, and cross-functional support.`;
  return summary;
}

function formatSkillList(skills) {
  return skills.length ? skills.join(' | ') : 'Skills will appear here after the job description is analysed.';
}

function tokenSet(text) {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9+#.\s-]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 2 && !STOP_WORDS.has(word))
  );
}

function commonCount(a, b) {
  let count = 0;
  for (const item of a) if (b.has(item)) count += 1;
  return count;
}

function includesConcept(text, keyword) {
  return text.toLowerCase().includes(keyword.toLowerCase());
}

function hasResumeSections(text) {
  return /(experience|education|skills|projects|summary)/i.test(text);
}

function normalizePhrase(value) {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function unique(values) {
  return [...new Set(values.filter(Boolean).map((value) => value.trim()).filter(Boolean))];
}

function cleanTitle(line) {
  if (!line) return '';
  const labelled = line.replace(/^(job title|title|role)\s*[:|-]\s*/i, '');
  return labelled.split(/\s+at\s+|[.|-]\s+(required|responsibilities|qualifications)/i)[0].slice(0, 80);
}

function cleanCompany(line) {
  if (!line) return '';
  const atMatch = line.match(/\bat\s+([A-Z][\w\s&.-]{1,70})(?:[.\n]|$)/);
  if (atMatch) return atMatch[1].trim().slice(0, 60);
  return line.replace(/^(company|about us)\s*[:|-]\s*/i, '').split(/[.|-]\s/)[0].slice(0, 60);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clamp(number, min, max) {
  return Math.max(min, Math.min(max, number));
}

const STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'also', 'among', 'and', 'are',
  'because', 'been', 'being', 'both', 'can', 'did', 'does', 'each', 'for',
  'from', 'had', 'has', 'have', 'into', 'its', 'more', 'most', 'must', 'not',
  'our', 'over', 'per', 'such', 'than', 'that', 'the', 'their', 'this', 'through',
  'to', 'under', 'using', 'was', 'were', 'will', 'with', 'within', 'work', 'your'
]);

function defaultAiModel() {
  return process.env.OPENAI_BASE_URL?.includes('openrouter') ? 'openai/gpt-4.1-mini' : 'gpt-4.1-mini';
}

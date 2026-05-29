import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Download,
  FileArchive,
  FileText,
  History,
  Home,
  LayoutDashboard,
  Loader2,
  Pencil,
  Save,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Upload,
  Wand2
} from 'lucide-react';
import './styles.css';

const API = '/api';

function App() {
  const [page, setPage] = useState('home');
  const [masterResume, setMasterResume] = useState(null);
  const [jobDescription, setJobDescription] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [currentVersion, setCurrentVersion] = useState(null);
  const [versions, setVersions] = useState([]);
  const [resumeDraft, setResumeDraft] = useState('');
  const [coverDraft, setCoverDraft] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState('');
  const [error, setError] = useState('');
  const [health, setHealth] = useState({ aiEnabled: false });

  useEffect(() => {
    refreshMaster();
    refreshVersions();
    fetchJson('/health').then(setHealth).catch(() => {});
  }, []);

  useEffect(() => {
    if (currentVersion) {
      setResumeDraft(currentVersion.customized_resume || currentVersion.customizedResume || '');
      setCoverDraft(currentVersion.cover_letter || currentVersion.coverLetter || '');
      setNotes(currentVersion.notes || '');
    }
  }, [currentVersion]);

  const stats = useMemo(() => {
    const best = versions.reduce((max, item) => Math.max(max, item.match_score || 0), 0);
    return [
      { label: 'Master Resume', value: masterResume ? 'Ready' : 'Missing' },
      { label: 'Versions', value: versions.length },
      { label: 'Best Score', value: best ? `${best}%` : '-' },
      { label: 'AI', value: health.aiEnabled ? (health.aiProvider || 'AI') : 'Local' }
    ];
  }, [masterResume, versions, health]);

  async function refreshMaster() {
    const data = await fetchJson('/resume/master');
    setMasterResume(data.resume);
  }

  async function refreshVersions() {
    const data = await fetchJson('/versions');
    setVersions(data.versions || []);
  }

  async function uploadResume(file) {
    setError('');
    setLoading('upload');
    try {
      const formData = new FormData();
      formData.append('resume', file);
      const response = await fetch(`${API}/resume/upload`, { method: 'POST', body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Upload failed');
      await refreshMaster();
      setPage('job');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading('');
    }
  }

  async function analyseJob() {
    setError('');
    setLoading('analyse');
    try {
      const data = await postJson('/analyze', { jobDescription });
      setAnalysis(data.analysis);
      setPage('results');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading('');
    }
  }

  async function customize(mode = 'balanced') {
    setError('');
    setLoading(mode);
    try {
      const data = await postJson('/customize', { jobDescription, mode, notes });
      setAnalysis(data.analysis);
      setCurrentVersion({
        id: data.id,
        customized_resume: data.customizedResume,
        cover_letter: data.coverLetter,
        notes
      });
      await refreshVersions();
      setPage('editor');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading('');
    }
  }

  async function loadVersion(id, targetPage = 'editor') {
    setError('');
    setLoading(`version-${id}`);
    try {
      const data = await fetchJson(`/versions/${id}`);
      setCurrentVersion(data.version);
      setAnalysis(data.version.analysis);
      setJobDescription(data.version.job_description);
      setPage(targetPage);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading('');
    }
  }

  async function saveVersion() {
    if (!currentVersion?.id) return;
    setLoading('save');
    try {
      const data = await putJson(`/versions/${currentVersion.id}`, {
        customizedResume: resumeDraft,
        coverLetter: coverDraft,
        notes
      });
      setCurrentVersion(data.version);
      await refreshVersions();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading('');
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setPage('home')} title="Home">
          <FileArchive size={24} />
          <span>Resume Agent</span>
        </button>
        <nav>
          <NavButton icon={Home} label="Home" active={page === 'home'} onClick={() => setPage('home')} />
          <NavButton icon={Upload} label="Upload" active={page === 'upload'} onClick={() => setPage('upload')} />
          <NavButton icon={BriefcaseBusiness} label="Job" active={page === 'job'} onClick={() => setPage('job')} />
          <NavButton icon={LayoutDashboard} label="Results" active={page === 'results'} onClick={() => setPage('results')} />
          <NavButton icon={Pencil} label="Editor" active={page === 'editor'} onClick={() => setPage('editor')} />
          <NavButton icon={FileText} label="Letter" active={page === 'cover'} onClick={() => setPage('cover')} />
          <NavButton icon={History} label="History" active={page === 'history'} onClick={() => setPage('history')} />
        </nav>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">Truthful ATS customization</p>
            <h1>{pageTitle(page)}</h1>
          </div>
          <div className={health.aiEnabled ? 'status ok' : 'status'}>
            <ShieldCheck size={16} />
            {health.aiEnabled ? `${health.aiProvider || 'AI'} enabled` : 'Local engine'}
          </div>
        </header>

        {error && <div className="alert">{error}</div>}

        {page === 'home' && (
          <section className="stack">
            <div className="stats-grid">
              {stats.map((stat) => (
                <div className="metric" key={stat.label}>
                  <span>{stat.label}</span>
                  <strong>{stat.value}</strong>
                </div>
              ))}
            </div>
            <div className="command-grid">
              <ActionPanel icon={Upload} title="Master Resume" value={masterResume?.file_name || 'No file uploaded'} action="Upload" onClick={() => setPage('upload')} />
              <ActionPanel icon={BriefcaseBusiness} title="Job Description" value={jobDescription ? `${jobDescription.length} characters` : 'Empty'} action="Paste" onClick={() => setPage('job')} />
              <ActionPanel icon={Wand2} title="Latest Version" value={versions[0] ? `${versions[0].job_title} at ${versions[0].company_name}` : 'No saved versions'} action="Open" onClick={() => versions[0] ? loadVersion(versions[0].id) : setPage('job')} />
            </div>
            <VersionTable versions={versions.slice(0, 5)} loading={loading} onOpen={loadVersion} />
          </section>
        )}

        {page === 'upload' && (
          <section className="panel upload-panel">
            <div className="upload-target">
              <Upload size={36} />
              <h2>Upload Master Resume</h2>
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={(event) => event.target.files?.[0] && uploadResume(event.target.files[0])}
              />
              {loading === 'upload' && <p className="muted">Extracting resume text...</p>}
            </div>
            {masterResume && (
              <div className="preview">
                <div className="section-head">
                  <h3>{masterResume.file_name}</h3>
                  <CheckCircle2 size={20} />
                </div>
                <pre>{masterResume.text}</pre>
              </div>
            )}
          </section>
        )}

        {page === 'job' && (
          <section className="panel">
            <textarea
              className="job-box"
              value={jobDescription}
              onChange={(event) => setJobDescription(event.target.value)}
              placeholder="Paste the job description here..."
            />
            <div className="actions">
              <button className="primary" onClick={analyseJob} disabled={!masterResume || !jobDescription || loading === 'analyse'}>
                {loading === 'analyse' ? <Loader2 className="spin" size={18} /> : <Sparkles size={18} />}
                Analyse
              </button>
              <button className="secondary" onClick={() => customize()} disabled={!masterResume || !jobDescription || Boolean(loading)}>
                {loading === 'balanced' ? <Loader2 className="spin" size={18} /> : <Wand2 size={18} />}
                Customize
              </button>
            </div>
          </section>
        )}

        {page === 'results' && (
          <ResultsPage analysis={analysis} loading={loading} onCustomize={customize} />
        )}

        {page === 'editor' && (
          <EditorPage
            version={currentVersion}
            masterResume={masterResume}
            resumeDraft={resumeDraft}
            setResumeDraft={setResumeDraft}
            notes={notes}
            setNotes={setNotes}
            onSave={saveVersion}
            loading={loading}
            onCover={() => setPage('cover')}
          />
        )}

        {page === 'cover' && (
          <CoverPage
            version={currentVersion}
            coverDraft={coverDraft}
            setCoverDraft={setCoverDraft}
            onSave={saveVersion}
            loading={loading}
          />
        )}

        {page === 'history' && (
          <VersionTable versions={versions} loading={loading} onOpen={loadVersion} />
        )}
      </main>
    </div>
  );
}

function ResultsPage({ analysis, loading, onCustomize }) {
  if (!analysis) return <EmptyState title="No analysis yet" action="Paste Job Description" />;
  const modes = [
    ['more technical', Sparkles, 'More technical'],
    ['more concise', FileText, 'More concise'],
    ['more biomedical focused', Stethoscope, 'Biomedical focus'],
    ['cybersecurity version', ShieldCheck, 'Cybersecurity'],
    ['biomedical engineering version', Stethoscope, 'Biomedical version']
  ];

  return (
    <section className="stack">
      <div className="score-band">
        <div className="score-ring" style={{ '--score': `${analysis.matchScore}%` }}>
          <strong>{analysis.matchScore}</strong>
          <span>/100</span>
        </div>
        <div>
          <p className="eyebrow">{analysis.extractedJob.companyName}</p>
          <h2>{analysis.extractedJob.jobTitle}</h2>
          <p className="muted">ATS match score</p>
        </div>
      </div>
      <div className="insight-grid">
        <InsightList title="Strong Matches" items={analysis.strongMatchingSkills} />
        <InsightList title="Missing Keywords" items={analysis.missingKeywords} danger />
        <InsightList title="Weak Areas" items={analysis.weakAreas} />
        <InsightList title="Recommended Changes" items={analysis.recommendedChanges} />
      </div>
      <div className="panel">
        <div className="section-head">
          <h3>Keyword Density</h3>
          <button className="primary" onClick={() => onCustomize('balanced')} disabled={Boolean(loading)}>
            {loading === 'balanced' ? <Loader2 className="spin" size={18} /> : <Wand2 size={18} />}
            Customize
          </button>
        </div>
        <div className="density-grid">
          {(analysis.keywordDensity || []).map((item) => (
            <div className="density" key={item.keyword}>
              <span>{item.keyword}</span>
              <strong>{item.resumeCount}/{item.jdCount}</strong>
            </div>
          ))}
        </div>
        <div className="mode-row">
          {modes.map(([mode, Icon, label]) => (
            <button key={mode} className="secondary" onClick={() => onCustomize(mode)} disabled={Boolean(loading)} title={label}>
              {loading === mode ? <Loader2 className="spin" size={18} /> : <Icon size={18} />}
              {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function EditorPage({ version, masterResume, resumeDraft, setResumeDraft, notes, setNotes, onSave, loading, onCover }) {
  if (!version) return <EmptyState title="No resume version selected" action="Generate Version" />;
  return (
    <section className="rewrite-layout">
      <div className="panel source-panel">
        <div className="section-head">
          <div>
            <p className="mini-label">Old text</p>
            <h3>Original Master Resume</h3>
          </div>
          <FileText size={20} />
        </div>
        <pre className="source-resume">{masterResume?.text || 'Upload a master resume to show the original text here.'}</pre>
      </div>

      <div className="panel editor-panel">
        <div className="section-head">
          <div>
            <p className="mini-label">New improved text</p>
            <h3>Brand New Resume</h3>
          </div>
          <div className="actions compact">
            <ExportButtons id={version.id} type="resume" />
            <button className="primary" onClick={onSave} disabled={loading === 'save'}>
              {loading === 'save' ? <Loader2 className="spin" size={18} /> : <Save size={18} />}
              Save
            </button>
            <button className="secondary icon-only" onClick={onCover} title="Cover Letter">
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
        <textarea className="document-editor" value={resumeDraft} onChange={(event) => setResumeDraft(event.target.value)} />
      </div>

      <aside className="side-panel">
        <h3>Changed Sections</h3>
        {(version.analysis?.changedSections || []).map((item) => (
          <div className="change" key={item.section}>
            <strong>{item.section}</strong>
            <span>{item.summary}</span>
          </div>
        ))}
        <label className="field-label" htmlFor="notes">Notes</label>
        <textarea id="notes" className="notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
      </aside>
    </section>
  );
}

function CoverPage({ version, coverDraft, setCoverDraft, onSave, loading }) {
  if (!version) return <EmptyState title="No cover letter selected" action="Generate Version" />;
  return (
    <section className="panel editor-panel">
      <div className="section-head">
        <h3>Cover Letter</h3>
        <div className="actions compact">
          <ExportButtons id={version.id} type="cover" />
          <button className="primary" onClick={onSave} disabled={loading === 'save'}>
            {loading === 'save' ? <Loader2 className="spin" size={18} /> : <Save size={18} />}
            Save
          </button>
        </div>
      </div>
      <textarea className="document-editor" value={coverDraft} onChange={(event) => setCoverDraft(event.target.value)} />
    </section>
  );
}

function VersionTable({ versions, loading, onOpen }) {
  return (
    <section className="panel">
      <div className="section-head">
        <h3>Version History</h3>
        <History size={20} />
      </div>
      <div className="table">
        <div className="table-row table-head">
          <span>Role</span>
          <span>Company</span>
          <span>Date</span>
          <span>Score</span>
          <span></span>
        </div>
        {versions.map((version) => (
          <div className="table-row" key={version.id}>
            <span>{version.job_title}</span>
            <span>{version.company_name}</span>
            <span>{new Date(version.created_at).toLocaleDateString()}</span>
            <strong>{version.match_score}%</strong>
            <button className="secondary icon-only" onClick={() => onOpen(version.id)} title="Open version">
              {loading === `version-${version.id}` ? <Loader2 className="spin" size={18} /> : <ArrowRight size={18} />}
            </button>
          </div>
        ))}
        {!versions.length && <p className="muted">No versions saved.</p>}
      </div>
    </section>
  );
}

function ExportButtons({ id, type }) {
  return (
    <div className="export-group">
      {['txt', 'docx', 'pdf'].map((format) => (
        <a key={format} className="secondary export" href={`${API}/versions/${id}/export?type=${type}&format=${format}`} title={`Download ${format.toUpperCase()}`}>
          <Download size={16} />
          {format.toUpperCase()}
        </a>
      ))}
    </div>
  );
}

function InsightList({ title, items = [], danger = false }) {
  return (
    <div className="panel insight">
      <h3>{title}</h3>
      <div className="chip-list">
        {items.slice(0, 12).map((item) => (
          <span className={danger ? 'chip danger' : 'chip'} key={item}>{item}</span>
        ))}
      </div>
    </div>
  );
}

function ActionPanel({ icon: Icon, title, value, action, onClick }) {
  return (
    <button className="action-panel" onClick={onClick}>
      <Icon size={22} />
      <span>{title}</span>
      <strong>{value}</strong>
      <em>{action}</em>
    </button>
  );
}

function EmptyState({ title, action }) {
  return (
    <section className="empty panel">
      <FileText size={42} />
      <h2>{title}</h2>
      <p>{action}</p>
    </section>
  );
}

function NavButton({ icon: Icon, label, active, onClick }) {
  return (
    <button className={active ? 'nav active' : 'nav'} onClick={onClick} title={label}>
      <Icon size={19} />
      <span>{label}</span>
    </button>
  );
}

function pageTitle(page) {
  return {
    home: 'Dashboard',
    upload: 'Upload Resume',
    job: 'Job Description',
    results: 'Results',
    editor: 'Resume Editor',
    cover: 'Cover Letter',
    history: 'Version History'
  }[page];
}

async function fetchJson(path) {
  const response = await fetch(`${API}${path}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function postJson(path, body) {
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function putJson(path, body) {
  const response = await fetch(`${API}${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

createRoot(document.getElementById('root')).render(<App />);

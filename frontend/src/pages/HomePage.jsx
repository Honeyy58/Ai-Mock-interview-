import { useRef, useState } from 'react';
import { api } from '../api/client';
import { IconAlertCircle, IconArrowRight, IconCheck, IconFileText, IconUpload } from '../components/Icons';

const ROLES = [
  { value: 'Data Analyst', desc: 'SQL, cleaning, metrics & dashboards' },
  { value: 'Python Developer', desc: 'Data structures, FastAPI & debugging' },
  { value: 'Custom', desc: 'Specify any fresher engineering role' },
];

const MODES = [
  { value: 'HR', desc: 'Behavioral & STAR scenarios' },
  { value: 'Technical', desc: 'Core concepts & debugging' },
  { value: 'Full mix', desc: 'Balanced technical & HR' },
];

const LEVELS = [
  { value: 'Beginner', desc: 'First internship or entry prep' },
  { value: 'Final year', desc: 'Campus placements & capstones' },
];

const SAMPLE_RESUME_TEXT = `Priya Nair — Final Year B.Tech Computer Science
Education: B.Tech CSE, 2026 (CGPA 8.4)
Skills: Python, SQL, Pandas, FastAPI, PostgreSQL, Git, Docker, Data Cleaning
Projects:
- Retail Order Quality Monitor: Built a Python & SQL pipeline that flagged duplicate order IDs and missing timestamps across 120k rows.
- Campus Study Hub API: Developed a FastAPI backend with SQLite persistence and automated pytest integration checks.`;

export function HomePage({ onSessionCreated }) {
  const fileInputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);

  const [resumeFile, setResumeFile] = useState(null);
  const [resumeProfile, setResumeProfile] = useState(null);
  const [sampleText, setSampleText] = useState('');
  const [parsingResume, setParsingResume] = useState(false);

  const [role, setRole] = useState('Data Analyst');
  const [customRole, setCustomRole] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [mode, setMode] = useState('Full mix');
  const [level, setLevel] = useState('Beginner');

  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [starting, setStarting] = useState(false);

  async function handleFileSelect(file) {
    if (!file) return;
    setErrors((prev) => ({ ...prev, resume: '' }));
    setSubmitError('');
    setSampleText('');
    setResumeFile(file);
    setParsingResume(true);
    try {
      const profile = await api.parseResume(file);
      setResumeProfile(profile);
    } catch (err) {
      setResumeFile(null);
      setResumeProfile(null);
      setErrors((prev) => ({ ...prev, resume: err.message }));
    } finally {
      setParsingResume(false);
    }
  }

  function handleUseSample() {
    setErrors((prev) => ({ ...prev, resume: '' }));
    setSubmitError('');
    setResumeFile(null);
    setSampleText(SAMPLE_RESUME_TEXT);
    setResumeProfile({
      filename: 'sample-fresher-resume.txt',
      word_count: 52,
      skills: ['Python', 'SQL', 'Pandas', 'FastAPI', 'PostgreSQL', 'Git', 'Docker'],
      projects: ['Retail Order Quality Monitor: Built a Python & SQL pipeline'],
    });
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileSelect(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const nextErrors = {};
    if (!resumeFile && !sampleText) {
      nextErrors.resume = 'Upload your resume (or load the sample fresher resume) before starting.';
    }
    if (role === 'Custom' && !customRole.trim()) {
      nextErrors.customRole = 'Enter a target role name when Custom is selected.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitError('');
    setStarting(true);

    try {
      const form = new FormData();
      if (resumeFile) {
        form.append('file', resumeFile);
      } else {
        form.append('resume_text', sampleText);
        form.append('filename', 'sample-fresher-resume.txt');
      }
      form.append('role', role);
      form.append('custom_role', customRole.trim());
      form.append('mode', mode);
      form.append('level', level);
      form.append('job_description', jobDescription.trim());

      const data = await api.startInterview(form);
      onSessionCreated(data.session);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setStarting(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Prepare your mock interview</h1>
          <p className="page-subtitle">
            Upload your resume, choose your target fresher track, and our multi-agent interviewer will tailor questions and rubric feedback.
          </p>
        </div>
      </header>

      <form className="setup-grid" onSubmit={handleSubmit} noValidate>
        {/* Step 1: Upload resume */}
        <section className="card step-card" aria-labelledby="step-1-heading">
          <div className="step-header">
            <span className="step-number" aria-hidden="true">1</span>
            <h2 id="step-1-heading" className="step-title">Upload resume</h2>
          </div>

          <input
            ref={fileInputRef}
            id="resume-upload-input"
            type="file"
            accept=".pdf,.docx,.txt,.md"
            className="visually-hidden"
            aria-describedby="resume-hint resume-error"
            onChange={(e) => handleFileSelect(e.target.files?.[0])}
          />

          <div
            className={`dropzone ${dragOver ? 'is-dragover' : ''}`}
            role="button"
            tabIndex={0}
            aria-label="Upload resume file. Drag and drop or press Enter to browse."
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            <IconUpload width={22} height={22} />
            <div className="dropzone-title">
              {parsingResume ? 'Reading resume...' : 'Drop your resume here or click to browse'}
            </div>
            <div id="resume-hint" className="dropzone-meta">
              Accepted formats: PDF, DOCX, TXT, or MD — maximum size 5 MB
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
            <span className="field-hint">Testing quickly without a file on hand?</span>
            <button type="button" className="btn btn-ghost" onClick={handleUseSample}>
              Use sample fresher resume
            </button>
          </div>

          {errors.resume && (
            <div id="resume-error" className="alert alert-error" role="alert">
              <IconAlertCircle width={18} height={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{errors.resume}</span>
            </div>
          )}

          {parsingResume && (
            <div className="resume-summary" aria-busy="true">
              <div className="skeleton skeleton-line" style={{ width: '40%' }} />
              <div className="skeleton skeleton-line" style={{ width: '75%' }} />
            </div>
          )}

          {resumeProfile && !parsingResume && (
            <div className="resume-summary">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-2)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-1)', fontWeight: 500, fontSize: 'var(--text-sm)' }}>
                  <IconFileText width={16} height={16} />
                  {resumeProfile.filename}
                </span>
                <span className="badge badge-success">
                  <IconCheck width={12} height={12} />
                  Parsed ({resumeProfile.word_count} words)
                </span>
              </div>
              {resumeProfile.skills?.length > 0 && (
                <div className="skill-tags" aria-label="Detected skills">
                  {resumeProfile.skills.map((skill) => (
                    <span key={skill} className="badge">{skill}</span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Step 2: Choose role */}
        <section className="card step-card" aria-labelledby="step-2-heading">
          <div className="step-header">
            <span className="step-number" aria-hidden="true">2</span>
            <h2 id="step-2-heading" className="step-title">Choose role</h2>
          </div>

          <fieldset className="choice-fieldset">
            <legend>Target fresher role</legend>
            <div className="choice-grid">
              {ROLES.map((item) => (
                <div key={item.value} className="choice-option">
                  <input
                    type="radio"
                    id={`role-${item.value}`}
                    name="role"
                    value={item.value}
                    checked={role === item.value}
                    onChange={() => {
                      setRole(item.value);
                      setErrors((prev) => ({ ...prev, customRole: '' }));
                    }}
                  />
                  <label className="choice-label" htmlFor={`role-${item.value}`}>
                    <strong>{item.value}</strong>
                    <span>{item.desc}</span>
                  </label>
                </div>
              ))}
            </div>
          </fieldset>

          {role === 'Custom' && (
            <div className="field">
              <label htmlFor="custom-role-input" className="field-label">
                Custom role title
              </label>
              <input
                id="custom-role-input"
                type="text"
                className="input"
                value={customRole}
                aria-invalid={Boolean(errors.customRole)}
                aria-describedby={errors.customRole ? 'custom-role-error' : undefined}
                placeholder="e.g. Junior Backend Engineer"
                onChange={(e) => {
                  setCustomRole(e.target.value);
                  if (errors.customRole) setErrors((prev) => ({ ...prev, customRole: '' }));
                }}
              />
              {errors.customRole && (
                <span id="custom-role-error" className="field-hint" style={{ color: 'var(--error)' }} role="alert">
                  {errors.customRole}
                </span>
              )}
            </div>
          )}
        </section>

        {/* Step 3: Optional job description */}
        <section className="card step-card" aria-labelledby="step-3-heading">
          <div className="step-header">
            <span className="step-number" aria-hidden="true">3</span>
            <h2 id="step-3-heading" className="step-title">Job description (optional)</h2>
          </div>

          <div className="field">
            <label htmlFor="jd-input" className="field-label">
              Paste key responsibilities or requirements
            </label>
            <span id="jd-hint" className="field-hint">
              The Interviewer Agent uses this to prioritize relevant follow-up questions.
            </span>
            <textarea
              id="jd-input"
              className="textarea"
              aria-describedby="jd-hint"
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="e.g. Write clean SQL queries, inspect dataset anomalies, build REST endpoints with FastAPI..."
            />
          </div>
        </section>

        {/* Step 4: Mode & level */}
        <section className="card step-card" aria-labelledby="step-4-heading">
          <div className="step-header">
            <span className="step-number" aria-hidden="true">4</span>
            <h2 id="step-4-heading" className="step-title">Interview mode and level</h2>
          </div>

          <div className="setup-split">
            <fieldset className="choice-fieldset">
              <legend>Mode</legend>
              <div className="choice-grid" style={{ gridTemplateColumns: '1fr' }}>
                {MODES.map((item) => (
                  <div key={item.value} className="choice-option">
                    <input
                      type="radio"
                      id={`mode-${item.value}`}
                      name="mode"
                      value={item.value}
                      checked={mode === item.value}
                      onChange={() => setMode(item.value)}
                    />
                    <label className="choice-label" htmlFor={`mode-${item.value}`}>
                      <strong>{item.value}</strong>
                      <span>{item.desc}</span>
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>

            <fieldset className="choice-fieldset">
              <legend>Experience level</legend>
              <div className="choice-grid" style={{ gridTemplateColumns: '1fr' }}>
                {LEVELS.map((item) => (
                  <div key={item.value} className="choice-option">
                    <input
                      type="radio"
                      id={`level-${item.value}`}
                      name="level"
                      value={item.value}
                      checked={level === item.value}
                      onChange={() => setLevel(item.value)}
                    />
                    <label className="choice-label" htmlFor={`level-${item.value}`}>
                      <strong>{item.value}</strong>
                      <span>{item.desc}</span>
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>
          </div>
        </section>

        {submitError && (
          <div className="alert alert-error" role="alert">
            <IconAlertCircle width={18} height={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{submitError}</span>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <button type="submit" className="btn btn-primary" disabled={starting || parsingResume}>
            <span>{starting ? 'Preparing interview...' : 'Start interview'}</span>
            <IconArrowRight width={16} height={16} />
          </button>
        </div>
      </form>
    </div>
  );
}

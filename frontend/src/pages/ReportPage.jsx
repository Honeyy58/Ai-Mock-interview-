import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { IconAlertCircle, IconDownload, IconExternalLink, IconFileText } from '../components/Icons';

function ScoreRing({ score }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="score-ring-wrap" aria-label={`Overall score ${clamped} out of 100`}>
      <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          stroke="var(--bg-subtle)"
          strokeWidth="8"
        />
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 52 52)"
        />
      </svg>
      <div className="score-ring-value">
        <strong>{clamped}</strong>
        <span>/ 100</span>
      </div>
    </div>
  );
}

export function ReportPage({ sessionId, onSelectSession, onGoHome }) {
  const [sessions, setSessions] = useState([]);
  const [activeId, setActiveId] = useState(sessionId || '');
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setActiveId(sessionId || '');
  }, [sessionId]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');

    api
      .listInterviews()
      .then(async (listRes) => {
        if (!mounted) return;
        const all = listRes.sessions || [];
        setSessions(all);

        const targetId =
          activeId ||
          all.find((s) => s.status === 'completed')?.id ||
          all[0]?.id ||
          '';

        if (!targetId) {
          setReportData(null);
          return;
        }
        if (targetId !== activeId) {
          setActiveId(targetId);
        }
        const rep = await api.getReport(targetId);
        if (!mounted) return;
        setReportData(rep);
      })
      .catch((err) => {
        if (mounted) setError(err.message);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [activeId]);

  if (loading) {
    return (
      <div>
        <div className="skeleton skeleton-title" />
        <div className="card skeleton skeleton-card" style={{ marginBottom: 'var(--space-4)' }} />
        <div className="two-col-cards">
          <div className="card skeleton skeleton-card" />
          <div className="card skeleton skeleton-card" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card" style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <div className="alert alert-error" role="alert">
          <IconAlertCircle width={18} height={18} />
          <span>{error}</span>
        </div>
        <div>
          <button type="button" className="btn btn-secondary" onClick={onGoHome}>
            Return to Home
          </button>
        </div>
      </div>
    );
  }

  if (!reportData) {
    return (
      <section className="card empty-state">
        <div className="empty-icon" aria-hidden="true">
          <IconFileText width={22} height={22} />
        </div>
        <h1 className="empty-title">No interview reports yet</h1>
        <p className="empty-text">
          Complete a mock interview to unlock your rubric breakdown, transcript evidence quotes, and 7-day practice plan.
        </p>
        <button type="button" className="btn btn-primary" onClick={onGoHome}>
          Start first interview
        </button>
      </section>
    );
  }

  const { session, report } = reportData;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Final interview report</h1>
          <p className="page-subtitle">{session.name}</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          {sessions.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
              <label htmlFor="report-session-select" className="field-label">
                Session
              </label>
              <select
                id="report-session-select"
                className="select"
                style={{ width: 'auto', minHeight: 40 }}
                value={session.id}
                onChange={(e) => {
                  setActiveId(e.target.value);
                  onSelectSession(e.target.value);
                }}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.created_at.slice(0, 10)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <a
            href={api.getReportPdfUrl(session.id)}
            download={`interview-report-${session.id}.pdf`}
            className="btn btn-primary"
          >
            <IconDownload width={16} height={16} />
            <span>Download PDF</span>
          </a>
        </div>
      </header>

      {/* Overall score + serif verdict */}
      <section className="card report-hero" aria-label="Overall evaluation">
        <ScoreRing score={report.overall_score} />
        <p className="report-verdict">{report.verdict}</p>
      </section>

      {/* Strong and Weak areas */}
      <div className="two-col-cards">
        <section className="card" aria-labelledby="strong-heading">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-3)' }}>
            <h2 id="strong-heading" className="section-heading" style={{ fontSize: 'var(--text-lg)' }}>
              Strong areas
            </h2>
            <span className="badge badge-success">Verified</span>
          </div>

          {report.strong_areas?.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {report.strong_areas.map((item, i) => (
                <article key={i} className="evidence-item">
                  <strong style={{ fontSize: 'var(--text-sm)' }}>{item.title}</strong>
                  <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{item.detail}</p>
                  {item.evidence_quote && (
                    <blockquote className="evidence-quote">“{item.evidence_quote}”</blockquote>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="field-hint">Answer more questions to surface strengths with transcript quotes.</p>
          )}
        </section>

        <section className="card" aria-labelledby="weak-heading">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-3)' }}>
            <h2 id="weak-heading" className="section-heading" style={{ fontSize: 'var(--text-lg)' }}>
              Areas to strengthen
            </h2>
            <span className="badge badge-warning">Priority</span>
          </div>

          {report.weak_areas?.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              {report.weak_areas.map((item, i) => (
                <article key={i} className="evidence-item">
                  <strong style={{ fontSize: 'var(--text-sm)' }}>{item.title}</strong>
                  <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{item.detail}</p>
                  {item.evidence_quote && (
                    <blockquote className="evidence-quote">“{item.evidence_quote}”</blockquote>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="field-hint">No major gaps flagged yet.</p>
          )}
        </section>
      </div>

      {/* 7-day practice plan */}
      <section className="card" style={{ marginTop: 'var(--space-4)' }} aria-labelledby="plan-heading">
        <h2 id="plan-heading" className="section-heading" style={{ fontSize: 'var(--text-lg)', marginBottom: 'var(--space-3)' }}>
          7-day practice plan
        </h2>

        {report.practice_plan?.length ? (
          <ol className="timeline">
            {report.practice_plan.map((step) => (
              <li key={step.day} className="timeline-item">
                <span className="timeline-day">Day {step.day}</span>
                <div>
                  <strong style={{ fontSize: 'var(--text-sm)', display: 'block' }}>{step.title}</strong>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{step.task}</span>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="field-hint">Complete your interview turns to generate a 7-day plan.</p>
        )}
      </section>

      {/* Free resources */}
      <section className="card" style={{ marginTop: 'var(--space-4)' }} aria-labelledby="resources-heading">
        <h2 id="resources-heading" className="section-heading" style={{ fontSize: 'var(--text-lg)', marginBottom: 'var(--space-3)' }}>
          Recommended free resources
        </h2>
        <ul className="resource-list">
          {report.resources?.map((res, i) => (
            <li key={i} className="resource-card">
              <span className="field-hint">{res.provider}</span>
              <a
                href={res.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 'var(--text-sm)' }}
              >
                <span>{res.title}</span>
                <IconExternalLink width={14} height={14} />
              </a>
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{res.focus}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { IconAlertCircle, IconTrendingUp } from '../components/Icons';

function ScoreLineChart({ series }) {
  const width = 680;
  const height = 220;
  const padX = 44;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const points = series.map((pt, idx) => {
    const x =
      series.length === 1
        ? padX + plotW / 2
        : padX + (idx / (series.length - 1)) * plotW;
    const y = padY + plotH - (Math.max(0, Math.min(100, pt.score)) / 100) * plotH;
    return { ...pt, x, y };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const gridTicks = [0, 25, 50, 75, 100];

  return (
    <figure className="chart-box">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={`Line chart of interview scores across ${series.length} completed sessions`}
        style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
      >
        {gridTicks.map((tick) => {
          const y = padY + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="var(--border-subtle)"
                strokeWidth="1"
              />
              <text
                x={padX - 10}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--text-muted)"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polylinePoints}
          />
        )}

        {points.map((pt) => (
          <g key={pt.session_id}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r="5"
              fill="var(--bg-surface)"
              stroke="var(--accent)"
              strokeWidth="2.5"
            />
            <text
              x={pt.x}
              y={height - 4}
              textAnchor="middle"
              fontSize="11"
              fill="var(--text-muted)"
            >
              {pt.label}
            </text>
            <text
              x={pt.x}
              y={pt.y - 11}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill="var(--text-primary)"
            >
              {pt.score}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="field-hint" style={{ marginTop: 'var(--space-2)' }}>
        Chronological overall scores (0–100) across completed sessions.
      </figcaption>
    </figure>
  );
}

export function ProgressPage({ onOpenReport, onOpenSession, onGoHome }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getProgress()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div>
        <div className="skeleton skeleton-title" />
        <div className="stats-row">
          <div className="card skeleton" style={{ height: 88 }} />
          <div className="card skeleton" style={{ height: 88 }} />
          <div className="card skeleton" style={{ height: 88 }} />
        </div>
        <div className="card skeleton skeleton-card" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert-error" role="alert">
        <IconAlertCircle width={18} height={18} />
        <span>{error}</span>
      </div>
    );
  }

  if (!data || data.total_sessions === 0) {
    return (
      <section className="card empty-state">
        <div className="empty-icon" aria-hidden="true">
          <IconTrendingUp width={22} height={22} />
        </div>
        <h1 className="empty-title">No progress history yet</h1>
        <p className="empty-text">
          Complete your first mock interview to start tracking score trends across roles and practice sessions.
        </p>
        <button type="button" className="btn btn-primary" onClick={onGoHome}>
          Start first interview
        </button>
      </section>
    );
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Progress</h1>
          <p className="page-subtitle">
            Track overall rubric scores and revisit recent interview sessions.
          </p>
        </div>
      </header>

      <div className="stats-row">
        <div className="card stat-card">
          <span className="stat-label">Completed sessions</span>
          <strong className="stat-value">{data.completed_sessions}</strong>
        </div>
        <div className="card stat-card">
          <span className="stat-label">Average score</span>
          <strong className="stat-value">{data.average_score !== null ? `${data.average_score}/100` : '—'}</strong>
        </div>
        <div className="card stat-card">
          <span className="stat-label">Best score</span>
          <strong className="stat-value">{data.best_score !== null ? `${data.best_score}/100` : '—'}</strong>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 'var(--space-4)' }} aria-labelledby="chart-heading">
        <h2 id="chart-heading" className="section-heading" style={{ fontSize: 'var(--text-lg)', marginBottom: 'var(--space-3)' }}>
          Score trajectory
        </h2>
        {data.series.length > 0 ? (
          <ScoreLineChart series={data.series} />
        ) : (
          <p className="field-hint">
            Finish at least one active session to plot your overall score chart.
          </p>
        )}
      </section>

      <section aria-labelledby="recent-table-heading">
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="recent-table-heading"
          className="table-wrapper"
        >
          <table className="data-table">
            <caption
              id="recent-table-heading"
              style={{
                textAlign: 'left',
                padding: 'var(--space-3)',
                fontWeight: 600,
                fontSize: 'var(--text-base)',
              }}
            >
              Recent sessions
            </caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Role &amp; Mode</th>
                <th scope="col">Level</th>
                <th scope="col">Progress</th>
                <th scope="col">Score</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_sessions.map((row) => (
                <tr key={row.id}>
                  <td data-label="Date">{row.created_at.slice(0, 10)}</td>
                  <td data-label="Role & Mode">
                    <strong>{row.role}</strong> · {row.mode}
                  </td>
                  <td data-label="Level">{row.level}</td>
                  <td data-label="Progress">
                    {row.questions_answered} / {row.total_questions}
                  </td>
                  <td data-label="Score" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {row.score !== null ? `${row.score}/100` : 'In progress'}
                  </td>
                  <td data-label="Action">
                    {row.status === 'completed' ? (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => onOpenReport(row.id)}
                      >
                        View report
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => onOpenSession(row.id)}
                      >
                        Resume
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

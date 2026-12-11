import { useEffect, useState } from 'react';
import { api } from '../api/client';
import {
  IconAlertCircle,
  IconArrowRight,
  IconChevronDown,
  IconClock,
  IconCpu,
  IconLightbulb,
  IconMessageSquare,
} from '../components/Icons';

function formatSeconds(sec) {
  const mins = String(Math.floor(sec / 60)).padStart(2, '0');
  const rem = String(sec % 60).padStart(2, '0');
  return `${mins}:${rem}`;
}

export function InterviewPage({ sessionId, onSessionUpdated, onOpenReport, onGoHome }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(Boolean(sessionId));
  const [loadError, setLoadError] = useState('');

  const [answer, setAnswer] = useState('');
  const [answerError, setAnswerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [hintText, setHintText] = useState('');
  const [hintLoading, setHintLoading] = useState(false);

  const [timerEnabled, setTimerEnabled] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Holds the evaluation just returned so the candidate reviews feedback before advancing
  const [reviewTurn, setReviewTurn] = useState(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);

  useEffect(() => {
    if (!sessionId) {
      setSession(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setLoadError('');
    setReviewTurn(null);
    setHintText('');
    setAnswer('');

    api
      .getInterview(sessionId)
      .then((res) => {
        if (!active) return;
        setSession(res.session);
        onSessionUpdated(res.session);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId]);

  useEffect(() => {
    if (!timerEnabled || reviewTurn || !session || session.status === 'completed') return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerEnabled, reviewTurn, session]);

  if (!sessionId) {
    return (
      <section className="card empty-state">
        <div className="empty-icon" aria-hidden="true">
          <IconMessageSquare width={22} height={22} />
        </div>
        <h1 className="empty-title">No active interview session</h1>
        <p className="empty-text">
          Set up your resume, target role, and interview mode on the Home page to start a guided mock interview.
        </p>
        <button type="button" className="btn btn-primary" onClick={onGoHome}>
          Configure new interview
        </button>
      </section>
    );
  }

  if (loading) {
    return (
      <div>
        <div className="skeleton skeleton-title" />
        <div className="interview-layout">
          <div className="card skeleton skeleton-card" style={{ height: 340 }} />
          <div className="card skeleton skeleton-card" style={{ height: 340 }} />
        </div>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', maxWidth: 560 }}>
        <div className="alert alert-error" role="alert">
          <IconAlertCircle width={18} height={18} />
          <span>{loadError || 'Interview session could not be loaded.'}</span>
        </div>
        <div>
          <button type="button" className="btn btn-secondary" onClick={onGoHome}>
            Return to Home
          </button>
        </div>
      </div>
    );
  }

  const questions = session.questions || [];
  const turns = session.turns || [];
  const currentIdx = session.current_index || 0;
  const activeQuestion = currentIdx < questions.length ? questions[currentIdx] : null;
  const qKey = activeQuestion ? `${currentIdx}:${activeQuestion.id}` : '';
  const hintUsed = Boolean(qKey && session.hint_used_for?.includes(qKey));
  const isCompleted = session.status === 'completed' && !reviewTurn;

  async function handleRequestHint() {
    setHintLoading(true);
    setAnswerError('');
    try {
      const res = await api.requestHint(session.id);
      setHintText(res.hint);
      setSession(res.session);
      onSessionUpdated(res.session);
    } catch (err) {
      setAnswerError(err.message);
    } finally {
      setHintLoading(false);
    }
  }

  async function handleSubmitAnswer(e) {
    e.preventDefault();
    const trimmed = answer.trim();
    if (trimmed.length < 5) {
      setAnswerError('Write at least one complete sentence before submitting your answer.');
      return;
    }
    setAnswerError('');
    setSubmitting(true);
    try {
      const res = await api.submitAnswer(session.id, trimmed);
      setSession(res.session);
      onSessionUpdated(res.session);
      setReviewTurn(res.turn);
      setCompareOpen(false);
      setAnswer('');
      setHintText('');
      setElapsedSeconds(0);
    } catch (err) {
      setAnswerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleContinueAfterReview() {
    if (session.status === 'completed') {
      onOpenReport(session.id);
      return;
    }
    setReviewTurn(null);
    setCompareOpen(false);
    setHintText('');
    setElapsedSeconds(0);
  }

  const evalData = reviewTurn?.evaluation;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Interview room</h1>
          <p className="page-subtitle">
            {session.role} — {session.mode} ({session.level})
          </p>
        </div>
        {session.status === 'completed' && (
          <button type="button" className="btn btn-primary" onClick={() => onOpenReport(session.id)}>
            View final report
            <IconArrowRight width={16} height={16} />
          </button>
        )}
      </header>

      <div className="interview-layout">
        {/* Left column: Chat-style transcript & Agent trace */}
        <section className="card" aria-labelledby="transcript-heading">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-3)' }}>
            <h2 id="transcript-heading" className="step-title">Interview transcript</h2>
            <span className="badge">{turns.length} answered</span>
          </div>

          <div className="transcript-panel">
            <div className="transcript-list">
              {turns.map((t, i) => (
                <div key={`${t.question_id}-${i}`} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <div className="msg-bubble msg-interviewer">
                    <div className="msg-meta">
                      <span>
                        Interviewer — Q{i + 1} ({t.category})
                        {t.is_followup ? ' · Follow-up' : ''}
                      </span>
                      <span>{t.evaluation?.overall_score}/10</span>
                    </div>
                    <p className="msg-text">{t.question}</p>
                  </div>
                  <div className="msg-bubble msg-candidate">
                    <div className="msg-meta">
                      <span>Your answer</span>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ minHeight: 28, fontSize: 'var(--text-xs)' }}
                        onClick={() => {
                          setReviewTurn(t);
                          setCompareOpen(false);
                        }}
                      >
                        Inspect feedback
                      </button>
                    </div>
                    <p className="msg-text">{t.answer}</p>
                  </div>
                </div>
              ))}

              {activeQuestion && !reviewTurn && (
                <div className="msg-bubble msg-interviewer" style={{ borderColor: 'var(--accent)' }}>
                  <div className="msg-meta">
                    <span>
                      Interviewer — Q{currentIdx + 1} ({activeQuestion.category})
                      {activeQuestion.is_followup ? ' · Follow-up' : ''}
                    </span>
                    <span className="badge badge-accent">Current</span>
                  </div>
                  <p className="msg-text">{activeQuestion.prompt}</p>
                </div>
              )}
            </div>
          </div>

          {/* Agentic AI activity trace */}
          {session.agent_trace?.length > 0 && (
            <div className="agent-trace-box">
              <button
                type="button"
                className="btn btn-ghost compare-toggle"
                aria-expanded={traceOpen}
                onClick={() => setTraceOpen((v) => !v)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  <IconCpu width={16} height={16} />
                  Agent activity ({session.agent_trace.length} steps)
                </span>
                <IconChevronDown
                  width={16}
                  height={16}
                  style={{ transform: traceOpen ? 'rotate(180deg)' : 'none', transition: 'transform var(--transition)' }}
                />
              </button>
              {traceOpen && (
                <ul className="agent-trace-list">
                  {session.agent_trace.map((step, idx) => (
                    <li key={idx}>
                      <strong>{step.agent}:</strong>
                      <span>{step.action}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* Right column: Active Question OR Feedback Panel */}
        <section aria-label="Question and evaluation workspace">
          {isCompleted ? (
            <div className="card empty-state">
              <h2 className="empty-title">Interview completed</h2>
              <p className="empty-text">
                You answered all {turns.length} questions. Open your diagnostic report for evidence quotes, a 7-day practice plan, and PDF export.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => onOpenReport(session.id)}>
                Open final report
              </button>
            </div>
          ) : reviewTurn && evalData ? (
            <div className="card feedback-panel" aria-live="polite">
              <div className="question-card-header">
                <div>
                  <span className="badge badge-accent">
                    Question {reviewTurn.question_index + 1} Feedback
                  </span>
                </div>
                <strong style={{ fontSize: 'var(--text-lg)', fontVariantNumeric: 'tabular-nums' }}>
                  {evalData.overall_score} / 10
                </strong>
              </div>

              {evalData.fallback_note && (
                <div className="alert alert-warning" role="status">
                  <IconAlertCircle width={18} height={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{evalData.fallback_note}</span>
                </div>
              )}

              {/* 4 rubric dimensions */}
              <div className="rubric-list">
                {evalData.dimensions?.map((dim) => (
                  <div key={dim.key} className="rubric-row">
                    <div className="rubric-row-head">
                      <span>{dim.label}</span>
                      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{dim.score} / 10</span>
                    </div>
                    <div className="rubric-bar-track" role="progressbar" aria-valuenow={dim.score} aria-valuemin={0} aria-valuemax={10} aria-label={dim.label}>
                      <div className="rubric-bar-fill" style={{ width: `${Math.min(100, dim.score * 10)}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {evalData.gaps?.length > 0 && (
                <div>
                  <h3 style={{ fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-1)' }}>
                    Observed gaps
                  </h3>
                  <ul className="gap-list">
                    {evalData.gaps.map((g, idx) => (
                      <li key={idx}>{g}</li>
                    ))}
                  </ul>
                </div>
              )}

              {evalData.followup_question && (
                <div className="alert alert-warning">
                  <IconMessageSquare width={18} height={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Follow-up queued:</strong> {evalData.followup_question}
                  </div>
                </div>
              )}

              {/* Collapsible model answer comparison */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 'var(--space-2)' }}>
                <button
                  type="button"
                  className="btn btn-secondary compare-toggle"
                  aria-expanded={compareOpen}
                  aria-controls="model-compare-panel"
                  onClick={() => setCompareOpen((v) => !v)}
                >
                  <span>Compare with model answer</span>
                  <IconChevronDown
                    width={16}
                    height={16}
                    style={{ transform: compareOpen ? 'rotate(180deg)' : 'none', transition: 'transform var(--transition)' }}
                  />
                </button>

                {compareOpen && evalData.comparison && (
                  <div id="model-compare-panel" style={{ marginTop: 'var(--space-3)', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                    <div className="compare-grid">
                      <div className="compare-col">
                        <h4>Your answer</h4>
                        <p>
                          {evalData.comparison.user_segments?.map((seg, i) => (
                            <span key={i} className={seg.kind === 'needs_precision' ? 'seg-gap' : ''}>
                              {seg.text}{' '}
                            </span>
                          ))}
                        </p>
                      </div>
                      <div className="compare-col">
                        <h4>Model answer</h4>
                        <p>
                          {evalData.comparison.model_segments?.map((seg, i) => (
                            <span key={i} className={seg.kind === 'missing_concept' ? 'seg-missing' : ''}>
                              {seg.text}{' '}
                            </span>
                          ))}
                        </p>
                      </div>
                    </div>

                    {evalData.comparison.key_differences?.length > 0 && (
                      <div>
                        <h4 style={{ fontSize: 'var(--text-xs)', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: 'var(--space-1)' }}>
                          Key differences highlighted
                        </h4>
                        <ul className="gap-list">
                          {evalData.comparison.key_differences.map((diff, i) => (
                            <li key={i}>{diff}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--space-2)' }}>
                <button type="button" className="btn btn-primary" onClick={handleContinueAfterReview}>
                  <span>{session.status === 'completed' ? 'View final report' : 'Next question'}</span>
                  <IconArrowRight width={16} height={16} />
                </button>
              </div>
            </div>
          ) : activeQuestion ? (
            <form className="card question-card" onSubmit={handleSubmitAnswer} noValidate>
              <div className="question-card-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  <span className="badge badge-accent">
                    Question {currentIdx + 1} of {questions.length}
                  </span>
                  <span className="badge">{activeQuestion.category}</span>
                  {activeQuestion.is_followup && <span className="badge badge-warning">Follow-up</span>}
                </div>

                <label className="timer-toggle" htmlFor="timer-toggle-input">
                  <input
                    id="timer-toggle-input"
                    type="checkbox"
                    checked={timerEnabled}
                    onChange={(e) => {
                      setTimerEnabled(e.target.checked);
                      if (!e.target.checked) setElapsedSeconds(0);
                    }}
                  />
                  <IconClock width={14} height={14} />
                  <span>Timer</span>
                  {timerEnabled && <span className="timer-readout">{formatSeconds(elapsedSeconds)}</span>}
                </label>
              </div>

              <h2 className="question-prompt">{activeQuestion.prompt}</h2>

              {(hintText || (hintUsed && activeQuestion.hint)) && (
                <div className="hint-box" role="status">
                  <strong>Hint:</strong> {hintText || activeQuestion.hint}
                </div>
              )}

              <div className="field">
                <label htmlFor="answer-textarea" className="field-label">
                  Your answer
                </label>
                <span id="answer-help" className="field-hint">
                  Aim for structured reasoning, concrete tools or edge cases, and measurable outcomes.
                </span>
                <textarea
                  id="answer-textarea"
                  className="textarea"
                  style={{ minHeight: 160 }}
                  aria-describedby="answer-help answer-error"
                  aria-invalid={Boolean(answerError)}
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    if (answerError) setAnswerError('');
                  }}
                  placeholder="Structure your answer clearly: context, approach, trade-offs, and outcome."
                />
              </div>

              {answerError && (
                <div id="answer-error" className="alert alert-error" role="alert">
                  <IconAlertCircle width={18} height={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{answerError}</span>
                </div>
              )}

              <div className="question-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={hintUsed || hintLoading || submitting}
                  onClick={handleRequestHint}
                >
                  <IconLightbulb width={16} height={16} />
                  <span>{hintUsed ? 'Hint used' : hintLoading ? 'Loading hint...' : 'Get a hint'}</span>
                </button>

                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <span>{submitting ? 'Evaluating answer...' : 'Submit answer'}</span>
                  <IconArrowRight width={16} height={16} />
                </button>
              </div>
            </form>
          ) : null}
        </section>
      </div>
    </div>
  );
}

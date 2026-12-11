import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { IconAlertCircle, IconCheck, IconTrash } from '../components/Icons';
import { getSystemTheme } from '../utils/theme';

export function SettingsPage({ themePref, onSelectTheme, onDataCleared }) {
  const [provider, setProvider] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState('');

  const sysTheme = getSystemTheme();

  useEffect(() => {
    let active = true;
    api
      .getSettings()
      .then((res) => {
        if (active) setProvider(res);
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

  async function handleConfirmDelete() {
    setDeleting(true);
    setDeleteMessage('');
    try {
      const res = await api.deleteAllData();
      setConfirmOpen(false);
      setDeleteMessage(`Deleted ${res.deleted_sessions} stored interview session(s).`);
      onDataCleared();
    } catch (err) {
      setConfirmOpen(false);
      setError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Manage display appearance, inspect LLM configuration status, or clear saved interview history.
          </p>
        </div>
      </header>

      <div className="settings-stack">
        {/* Theme preference */}
        <section className="card" aria-labelledby="theme-heading">
          <h2 id="theme-heading" className="step-title" style={{ marginBottom: 'var(--space-2)' }}>
            Appearance
          </h2>
          <p className="field-hint" style={{ marginBottom: 'var(--space-3)' }}>
            Follow your operating system theme automatically or pin Light / Dark mode.
          </p>

          <fieldset className="choice-fieldset">
            <legend className="visually-hidden">Color theme</legend>
            <div className="theme-options">
              {[
                { value: 'system', title: 'System', sub: `Currently ${sysTheme}` },
                { value: 'light', title: 'Light', sub: 'Near-white surface' },
                { value: 'dark', title: 'Dark', sub: 'Deep charcoal surface' },
              ].map((opt) => (
                <div key={opt.value} className="choice-option">
                  <input
                    type="radio"
                    id={`theme-pref-${opt.value}`}
                    name="theme-pref"
                    value={opt.value}
                    checked={themePref === opt.value}
                    onChange={() => onSelectTheme(opt.value)}
                  />
                  <label className="choice-label" htmlFor={`theme-pref-${opt.value}`}>
                    <strong>{opt.title}</strong>
                    <span>{opt.sub}</span>
                  </label>
                </div>
              ))}
            </div>
          </fieldset>
        </section>

        {/* LLM provider status */}
        <section className="card" aria-labelledby="provider-heading">
          <h2 id="provider-heading" className="step-title" style={{ marginBottom: 'var(--space-2)' }}>
            LLM provider status
          </h2>

          {loading ? (
            <div className="skeleton skeleton-line" style={{ width: '65%' }} />
          ) : error ? (
            <div className="alert alert-error" role="alert">
              <IconAlertCircle width={18} height={18} />
              <span>{error}</span>
            </div>
          ) : provider ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <span className={`badge ${provider.configured ? 'badge-success' : 'badge-warning'}`}>
                  {provider.configured ? 'Live API Key Detected' : 'API Key Missing'}
                </span>
                <strong style={{ fontSize: 'var(--text-sm)' }}>{provider.provider}</strong>
                <span className="field-hint">Model: {provider.model}</span>
              </div>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                {provider.message}
              </p>
              <p className="field-hint">
                API keys are read solely on the server from <code>.env</code> and are never transmitted or displayed in the browser.
              </p>
            </div>
          ) : null}
        </section>

        {/* Delete data */}
        <section className="card" aria-labelledby="data-heading">
          <h2 id="data-heading" className="step-title" style={{ marginBottom: 'var(--space-2)' }}>
            Data and privacy
          </h2>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginBottom: 'var(--space-3)' }}>
            Remove all saved resumes, interview transcripts, evaluations, and progress scores stored locally in this workspace.
          </p>

          {deleteMessage && (
            <div className="alert alert-success" role="status" style={{ marginBottom: 'var(--space-3)' }}>
              <IconCheck width={18} height={18} />
              <span>{deleteMessage}</span>
            </div>
          )}

          <button type="button" className="btn btn-danger" onClick={() => setConfirmOpen(true)}>
            <IconTrash width={16} height={16} />
            <span>Delete my data</span>
          </button>
        </section>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete all interview data?"
        description="This permanently erases all stored mock interview sessions, transcripts, reports, and progress metrics. This action cannot be undone."
        confirmLabel="Delete permanently"
        busy={deleting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

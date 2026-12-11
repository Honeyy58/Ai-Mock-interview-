import { useState } from 'react';
import {
  IconCpu,
  IconFileText,
  IconHome,
  IconMenu,
  IconMessageSquare,
  IconMoon,
  IconSettings,
  IconSun,
  IconTrendingUp,
  IconX,
} from './Icons';
import { getResolvedTheme } from '../utils/theme';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', path: '/', icon: IconHome },
  { id: 'interview', label: 'Interview', path: '/interview', icon: IconMessageSquare },
  { id: 'reports', label: 'Reports', path: '/reports', icon: IconFileText },
  { id: 'progress', label: 'Progress', path: '/progress', icon: IconTrendingUp },
  { id: 'settings', label: 'Settings', path: '/settings', icon: IconSettings },
];

export function AppShell({
  currentRoute,
  onNavigate,
  sessionName,
  providerStatus,
  themePref,
  onToggleTheme,
  bannerDismissed,
  onDismissBanner,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const resolvedTheme = getResolvedTheme(themePref);
  const showDemoBanner = providerStatus && !providerStatus.configured && !bannerDismissed;

  function handleNav(path) {
    setDrawerOpen(false);
    onNavigate(path);
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <div
        className={`sidebar-backdrop ${drawerOpen ? 'is-open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside className={`sidebar ${drawerOpen ? 'is-open' : ''}`} aria-label="Workspace navigation">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <IconCpu width={18} height={18} />
          </div>
          <div className="brand-text">
            <span className="brand-name">PrepBench</span>
            <span className="brand-sub">Fresher Interviewer</span>
          </div>
        </div>

        <nav aria-label="Primary" className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isCurrent = currentRoute === item.id;
            return (
              <a
                key={item.id}
                href={item.path}
                className="nav-link"
                aria-current={isCurrent ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.path);
                }}
              >
                <Icon />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <span>Agentic Pipeline</span>
          <span>
            {providerStatus?.configured
              ? `${providerStatus.provider} (${providerStatus.model})`
              : 'API Key Required (.env)'}
          </span>
        </div>
      </aside>

      <div className="shell-main">
        {showDemoBanner && (
          <div className="demo-banner" role="region" aria-label="API configuration notice">
            <div className="demo-banner-content">
              <span className="demo-banner-dot" aria-hidden="true" />
              <span>
                No LLM API key detected in .env — add GROQ_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY and restart the server.
              </span>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              aria-label="Dismiss configuration notice"
              onClick={onDismissBanner}
            >
              <IconX width={16} height={16} />
            </button>
          </div>
        )}

        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen((v) => !v)}
            >
              <IconMenu />
            </button>
            <div className="session-pill" title={sessionName || 'No active session'}>
              <span>Session:</span>
              <strong>{sessionName || 'New Setup'}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {resolvedTheme === 'dark' ? <IconSun /> : <IconMoon />}
            </button>
          </div>
        </header>

        <main id="main-content" className="page-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}

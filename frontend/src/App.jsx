import { useEffect, useState } from 'react';
import { api } from './api/client';
import { AppShell } from './components/AppShell';
import { HomePage } from './pages/HomePage';
import { InterviewPage } from './pages/InterviewPage';
import { ProgressPage } from './pages/ProgressPage';
import { ReportPage } from './pages/ReportPage';
import { SettingsPage } from './pages/SettingsPage';
import { applyThemePreference, getStoredTheme, toggleTwoStateTheme } from './utils/theme';

function parseRoute(pathname) {
  if (pathname.startsWith('/interview')) return 'interview';
  if (pathname.startsWith('/reports')) return 'reports';
  if (pathname.startsWith('/progress')) return 'progress';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'home';
}

const ROUTE_TITLES = {
  home: 'Setup Interview | PrepBench',
  interview: 'Interview Room | PrepBench',
  reports: 'Final Report | PrepBench',
  progress: 'Progress | PrepBench',
  settings: 'Settings | PrepBench',
};

export function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [activeSessionId, setActiveSessionId] = useState(() => {
    try {
      return localStorage.getItem('active_session_id') || '';
    } catch {
      return '';
    }
  });
  const [activeSessionName, setActiveSessionName] = useState('');
  const [providerStatus, setProviderStatus] = useState(null);
  const [themePref, setThemePref] = useState(() => getStoredTheme());
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => {
    document.title = ROUTE_TITLES[route] || 'PrepBench';
  }, [route]);

  useEffect(() => {
    const onPopState = () => setRoute(parseRoute(window.location.pathname));
    const onStorage = (e) => {
      if (e.key === 'color-scheme') {
        const next = getStoredTheme();
        setThemePref(next);
        applyThemePreference(next);
      }
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setProviderStatus(res))
      .catch(() => {
        setProviderStatus({
          provider: 'Not configured',
          configured: false,
          model: '—',
          mode: 'unconfigured',
        });
      });
  }, []);

  useEffect(() => {
    if (!activeSessionId) {
      setActiveSessionName('');
      return;
    }
    api
      .getInterview(activeSessionId)
      .then((res) => setActiveSessionName(res.session.name))
      .catch(() => {
        setActiveSessionId('');
        setActiveSessionName('');
      });
  }, [activeSessionId]);

  function navigate(path) {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(parseRoute(path));
  }

  function rememberSession(session) {
    if (!session) return;
    setActiveSessionId(session.id);
    setActiveSessionName(session.name);
    try {
      localStorage.setItem('active_session_id', session.id);
    } catch {
      // ignore
    }
  }

  function handleToggleTheme() {
    const next = toggleTwoStateTheme();
    setThemePref(next);
  }

  function handleSelectTheme(pref) {
    applyThemePreference(pref);
    setThemePref(pref);
  }

  function handleDataCleared() {
    setActiveSessionId('');
    setActiveSessionName('');
    try {
      localStorage.removeItem('active_session_id');
    } catch {
      // ignore
    }
  }

  return (
    <AppShell
      currentRoute={route}
      onNavigate={navigate}
      sessionName={activeSessionName}
      providerStatus={providerStatus}
      themePref={themePref}
      onToggleTheme={handleToggleTheme}
      bannerDismissed={bannerDismissed}
      onDismissBanner={() => setBannerDismissed(true)}
    >
      {route === 'home' && (
        <HomePage
          onSessionCreated={(session) => {
            rememberSession(session);
            navigate('/interview');
          }}
        />
      )}

      {route === 'interview' && (
        <InterviewPage
          sessionId={activeSessionId}
          onSessionUpdated={rememberSession}
          onOpenReport={(sid) => {
            setActiveSessionId(sid);
            navigate('/reports');
          }}
          onGoHome={() => navigate('/')}
        />
      )}

      {route === 'reports' && (
        <ReportPage
          sessionId={activeSessionId}
          onSelectSession={(sid) => setActiveSessionId(sid)}
          onGoHome={() => navigate('/')}
        />
      )}

      {route === 'progress' && (
        <ProgressPage
          onOpenReport={(sid) => {
            setActiveSessionId(sid);
            navigate('/reports');
          }}
          onOpenSession={(sid) => {
            setActiveSessionId(sid);
            navigate('/interview');
          }}
          onGoHome={() => navigate('/')}
        />
      )}

      {route === 'settings' && (
        <SettingsPage
          themePref={themePref}
          onSelectTheme={handleSelectTheme}
          onDataCleared={handleDataCleared}
        />
      )}
    </AppShell>
  );
}

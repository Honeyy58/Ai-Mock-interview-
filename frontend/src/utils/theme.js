const STORAGE_KEY = 'color-scheme';

export function getStoredTheme() {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : 'system';
  } catch {
    return 'system';
  }
}

export function getSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function getResolvedTheme(pref = getStoredTheme()) {
  return pref === 'system' ? getSystemTheme() : pref;
}

export function applyThemePreference(pref) {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (pref === 'light' || pref === 'dark') {
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // ignore storage restrictions
    }
    if (meta) meta.setAttribute('content', pref);
  } else {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    if (meta) meta.setAttribute('content', 'light dark');
  }
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
    });
  });
}

export function toggleTwoStateTheme() {
  const currentRendered = getResolvedTheme();
  const target = currentRendered === 'dark' ? 'light' : 'dark';
  const sys = getSystemTheme();
  const nextPref = target === sys ? 'system' : target;
  applyThemePreference(nextPref);
  return nextPref;
}

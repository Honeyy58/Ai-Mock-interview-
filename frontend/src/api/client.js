const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const message = data?.detail || 'Request failed. Please try again.';
    throw new Error(message);
  }
  return data;
}

export const api = {
  getSettings() {
    return request('/settings');
  },
  parseResume(file) {
    const form = new FormData();
    form.append('file', file);
    return request('/resume/parse', { method: 'POST', body: form });
  },
  startInterview(formData) {
    return request('/interviews', { method: 'POST', body: formData });
  },
  listInterviews() {
    return request('/interviews');
  },
  getInterview(sessionId) {
    return request(`/interviews/${sessionId}`);
  },
  requestHint(sessionId) {
    return request(`/interviews/${sessionId}/hint`, { method: 'POST' });
  },
  submitAnswer(sessionId, answer) {
    return request(`/interviews/${sessionId}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer }),
    });
  },
  getReport(sessionId) {
    return request(`/interviews/${sessionId}/report`);
  },
  getReportPdfUrl(sessionId) {
    return `${API_BASE}/interviews/${sessionId}/report/pdf`;
  },
  getProgress() {
    return request('/progress');
  },
  deleteAllData() {
    return request('/data', { method: 'DELETE' });
  },
};

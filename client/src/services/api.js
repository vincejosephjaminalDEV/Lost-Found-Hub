// Tiny fetch wrapper. All requests go to /api (proxied to Express) and send the session cookie.
//
// `session` tracks which account the UI believes is logged in. It is sent as a header ONLY so the
// server can reject the request if the browser's cookie now belongs to a different account
// (e.g. you logged in as someone else in another tab). The server never uses it to pick a sender.
export const session = { userId: null, onMismatch: null };

async function request(path, { method = 'GET', body, form } = {}) {
  const opts = { method, credentials: 'include', headers: {} };
  if (session.userId && path !== '/auth/me') opts.headers['X-FoundIt-User'] = String(session.userId);
  if (form) opts.body = form;
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try { res = await fetch('/api' + path, opts); }
  catch { throw new Error('Cannot reach the server. Is the backend running?'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed.');
    err.status = res.status;
    err.code = data.code;
    if (data.code === 'SESSION_MISMATCH' && session.onMismatch) session.onMismatch();
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, body) => request(p, { method: 'POST', body: body ?? {} }),
  put: (p, body) => request(p, { method: 'PUT', body }),
  del: (p) => request(p, { method: 'DELETE' }),
  postForm: (p, form) => request(p, { method: 'POST', form }),
  putForm: (p, form) => request(p, { method: 'PUT', form }),
};

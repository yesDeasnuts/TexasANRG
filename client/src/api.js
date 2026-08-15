const TOKEN_KEY = 'texasarng.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function request(method, url, body, isForm = false) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!isForm && body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`/api${url}`, {
    method,
    headers,
    body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  let payload = null;
  try { payload = await res.json(); } catch { /* empty body */ }

  if (res.status === 401 && !url.startsWith('/auth/login')) {
    setToken(null);
    window.dispatchEvent(new CustomEvent('texasarng:signout'));
  }
  if (!res.ok) {
    throw new ApiError(payload?.error || `Request failed (${res.status})`, res.status, payload);
  }
  return payload;
}

export const api = {
  get:   (url) => request('GET', url),
  post:  (url, body) => request('POST', url, body),
  patch: (url, body) => request('PATCH', url, body),
  put:   (url, body) => request('PUT', url, body),
  del:   (url, body) => request('DELETE', url, body),
  upload: (url, file) => {
    const fd = new FormData();
    fd.append('image', file);
    return request('POST', url, fd, true);
  },
};

export const qs = (params) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '' && v !== 'all') s.set(k, v);
  }
  const str = s.toString();
  return str ? `?${str}` : '';
};

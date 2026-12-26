const API_BASE = 'http://localhost:8000/api';
const TOKEN_KEY = 'jeepgo_token';
let memoryToken = null; // fallback when the browser blocks localStorage

export const getToken = () => {
  try { if (typeof localStorage !== 'undefined') return localStorage.getItem(TOKEN_KEY) || memoryToken; } catch (e) {}
  return memoryToken;
};
export const setToken = (t) => {
  memoryToken = t;
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(TOKEN_KEY, t); } catch (e) {}
};
export const clearToken = () => {
  memoryToken = null;
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(TOKEN_KEY); } catch (e) {}
};

// One place that talks to the backend: adds the token, and turns every failure into a readable message
async function call(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new Error('Cannot reach the server. Check that the backend is running.');
  }
  let data = null;
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) {
    const err = new Error(typeof data?.detail === 'string' ? data.detail : 'Please check your details and try again.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const signupRequest = (name, email, password) =>
  call('/auth/signup', { method: 'POST', body: { full_name: name, email, password } });

export const loginRequest = (email, password) =>
  call('/auth/login', { method: 'POST', body: { email, password } });

export const meRequest = async (token) => (await call('/auth/me', { token })).user;

const placeBody = (p) => ({ name: p.name, lat: p.lat, lng: p.lng });

export async function saveBookmark({ start, dest }) {
  try {
    return await call('/bookmarks', {
      method: 'POST', token: getToken(), body: { start: placeBody(start), dest: placeBody(dest) },
    });
  } catch (e) {
    if (e.status === 401) clearToken(); // the saved login is no longer valid
    throw e;
  }
}

// Ready for the Bookmark tab
export const listBookmarks = async () => (await call('/bookmarks', { token: getToken() })).bookmarks;
export const deleteBookmark = (id) => call(`/bookmarks/${id}`, { method: 'DELETE', token: getToken() });
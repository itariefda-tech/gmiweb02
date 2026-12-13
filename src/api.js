const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
  });

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    const fallbackMsg = response.status === 404
      ? 'Endpoint API belum aktif (404). Pastikan backend server/index.mjs sudah dijalankan ulang.'
      : `Permintaan ke server gagal (${response.status}).`;
    const error = new Error(payload?.message || payload?.error || fallbackMsg);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

export function apiJson(path, method, body) {
  return apiRequest(path, { method, body: JSON.stringify(body) });
}

export async function apiJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  if (response.status === 204) return { ok: true, status: 204, data: null };
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

export const authApi = {
  me: () => apiJson("/api/auth/me"),
  register: (username, password) =>
    apiJson("/api/auth/register", { method: "POST", body: JSON.stringify({ username, password }) }),
  login: (username, password) =>
    apiJson("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => apiJson("/api/auth/logout", { method: "POST" }),
};

export const notebookApi = {
  get: () => apiJson("/api/notebook"),
  save: (expectedRevision, payload) =>
    apiJson("/api/notebook", {
      method: "PUT",
      body: JSON.stringify({ expectedRevision, payload }),
    }),
  reset: () => apiJson("/api/notebook/reset", { method: "POST" }),
};

export const aiApi = {
  status: () => apiJson("/api/tutor", { signal: AbortSignal.timeout(8000) }),
  tutor: (payload) => apiJson("/api/tutor", { method: "POST", body: JSON.stringify(payload) }),
  extract: (payload, signal) =>
    apiJson("/api/import", {
      method: "POST",
      body: JSON.stringify(payload),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(65000)]) : AbortSignal.timeout(65000),
    }),
};

export const visitApi = {
  record: (site, visitor) =>
    fetch("/api/visits", {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site, visitor }),
      keepalive: true,
      signal: AbortSignal.timeout(12000),
    }),
  report: async (code) => {
    const response = await fetch(`/api/visits/report?code=${encodeURIComponent(code)}`, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 403) throw new Error("denied");
    if (!response.ok) throw new Error("unavailable");
    return response.json();
  },
};

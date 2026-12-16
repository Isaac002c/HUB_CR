// URLs relativas — o Next.js proxy (next.config.js rewrites) encaminha para o backend
const API_URL = '';
const DEFAULT_TIMEOUT_MS = 30_000;

export const fetchWithTimeout = async (url, options = {}) => {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: callerSignal, ...fetchOptions } = options;
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const timeoutSeconds = Math.ceil(timeoutMs / 1000);
  const abortFromCaller = () => controller.abort(callerSignal.reason);

  if (callerSignal?.aborted) abortFromCaller();
  else callerSignal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    return await fetch(url, { ...fetchOptions, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted && !callerSignal?.aborted) {
      throw new Error(`A solicitação demorou mais de ${timeoutSeconds} segundos. Verifique sua conexão e tente novamente.`);
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timeoutId);
    callerSignal?.removeEventListener('abort', abortFromCaller);
  }
};

const getAuthHeaders = () => {
  if (typeof window !== 'undefined') {
    let token =
      localStorage.getItem('token') ||
      localStorage.getItem('auth-token') ||
      '';

    if (!token && document.cookie) {
      const cookies = document.cookie.split(';').reduce((acc, cookie) => {
        const [key, value] = cookie.trim().split('=');
        acc[key] = value;
        return acc;
      }, {});
      token = cookies['auth-token'] || cookies['token'] || '';
    }

    return {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    };
  }

  return { 'Content-Type': 'application/json' };
};

export const apiRequest = async (endpoint, options = {}) => {
  const res = await fetchWithTimeout(`${API_URL}${endpoint}`, {
    method: options.method || 'GET',
    headers: {
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
    credentials: 'include',
    body: options.body ? JSON.stringify(options.body) : undefined,
    timeoutMs: options.timeoutMs,
    signal: options.signal,
  });

  const text = await res.text();

  if (!res.ok) {
    let errorMessage = `HTTP ${res.status}`;
    try {
      const errorData = JSON.parse(text);
      errorMessage = errorData.error || errorData.message || errorMessage;
    } catch {
      errorMessage = text || errorMessage;
    }
    throw new Error(errorMessage);
  }

  if (!text) return { success: true, data: null };

  return JSON.parse(text);
};

export const downloadApiFile = async (endpoint, fallbackName = 'download', options = {}) => {
  const res = await fetchWithTimeout(`${API_URL}${endpoint}`, {
    method: options.method || 'GET',
    headers: {
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
    credentials: 'include',
    body: options.body ? JSON.stringify(options.body) : undefined,
    timeoutMs: options.timeoutMs ?? 120_000,
    signal: options.signal,
  });

  if (!res.ok) {
    const text = await res.text();
    let errorMessage = `HTTP ${res.status}`;
    try {
      const errorData = JSON.parse(text);
      errorMessage = errorData.error || errorData.message || errorMessage;
    } catch {
      errorMessage = text || errorMessage;
    }
    throw new Error(errorMessage);
  }

  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename\*?=(?:UTF-8''|"?)([^";]+)/i);
  let filename = fallbackName;
  if (match?.[1]) {
    try { filename = decodeURIComponent(match[1].replace(/"$/g, '').trim()); }
    catch { filename = match[1].replace(/"$/g, '').trim(); }
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
};

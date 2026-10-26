export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8787').replace(/\/$/, '');

/** Error raised for any non-2xx API response, carrying the HTTP status and API error code. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  const isBinary = init.body instanceof Blob || init.body instanceof FormData || init.body instanceof ArrayBuffer;
  if (!isBinary && init.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (token) headers.set('authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('Could not reach Vilha. Check your internet connection and try again.', 0, 'NETWORK');
  }
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fallback = response.status === 429 ? 'Too many requests. Please wait a moment and try again.' : 'Something went wrong. Please try again.';
    throw new ApiError(body.error?.message || fallback, response.status, body.error?.code);
  }
  return (body.data ?? body) as T;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

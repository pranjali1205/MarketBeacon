const base = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';
export async function api<T>(path: string): Promise<T> {
  const response = await fetch(`${base}${path}`);
  if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error ?? `Request failed (${response.status})`); }
  return response.json();
}

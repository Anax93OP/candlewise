export function isAbort(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === 'AbortError' || error.name === 'TimeoutError'
    : error instanceof Error && error.name === 'AbortError';
}

export function linkAbort(parent: AbortSignal, ms: number): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('The request timed out.', 'TimeoutError')), ms);
  const onAbort = () => controller.abort(parent.reason);
  if (parent.aborted) controller.abort(parent.reason);
  else parent.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    cancel: () => {
      clearTimeout(timer);
      parent.removeEventListener('abort', onAbort);
    },
  };
}

export async function getJson<T>(url: string, parent: AbortSignal, timeoutMs = 12000): Promise<T> {
  const linked = linkAbort(parent, timeoutMs);
  try {
    const response = await fetch(url, {
      signal: linked.signal,
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(httpMessage(response.status, text));
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new Error('The response was not JSON.');
    }
  } catch (error) {
    if (parent.aborted) throw error;
    if (error instanceof TypeError) throw new Error('The browser could not reach this service.');
    throw error;
  } finally {
    linked.cancel();
  }
}

function httpMessage(status: number, text: string): string {
  if (status === 451) return 'Refused (451). This region is blocked by the service.';
  if (status === 403) return 'Refused (403).';
  if (status === 429) return 'Rate limit reached.';
  const fromBody = messageFromBody(text);
  if (fromBody) return fromBody;
  return `Request failed (${status}).`;
}

export function messageFromBody(text: string): string | null {
  if (!text.startsWith('{') && !text.startsWith('[')) return null;
  try {
    const body = JSON.parse(text) as Record<string, unknown>;
    const msg = body.message || body.msg || body.error || body.Note || body['Error Message'] || body.Information;
    if (typeof msg === 'string' && msg.trim()) return msg.trim().slice(0, 280);
  } catch {
    return null;
  }
  return null;
}

export function finite(value: unknown): number | null {
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

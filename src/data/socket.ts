export function openSocket(
  url: string,
  options: {
    signal: AbortSignal;
    onOpen?: (send: (payload: unknown) => void) => void;
    onMessage: (raw: string) => void;
  },
): void {
  let stopped = false;
  let socket: WebSocket | null = null;
  let attempt = 0;
  let timer = 0;

  const stop = () => {
    stopped = true;
    window.clearTimeout(timer);
    socket?.close();
  };
  if (options.signal.aborted) return;
  options.signal.addEventListener('abort', stop, { once: true });

  const connect = () => {
    if (stopped) return;
    const next = new WebSocket(url);
    socket = next;
    next.addEventListener('open', () => {
      attempt = 0;
      options.onOpen?.((payload) => {
        if (next.readyState === WebSocket.OPEN) {
          next.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
        }
      });
    });
    next.addEventListener('message', (event) => options.onMessage(String(event.data)));
    next.addEventListener('close', () => {
      if (stopped) return;
      const delay = Math.min(30_000, 1000 * 2 ** attempt);
      attempt += 1;
      timer = window.setTimeout(connect, delay);
    });
  };
  connect();
}

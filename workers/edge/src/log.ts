export const now = () => Date.now();

export const requestId = (request: Request) =>
  request.headers.get('cf-ray') ||
  (globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`);

export const logRequest = (
  level: 'info' | 'warn' | 'error',
  event: string,
  details: Record<string, unknown>,
) => {
  const line = JSON.stringify({ event, ...details });
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
};

/** A browser WebSocket handshake. Its 101 response carries the socket: it must go back untouched. */
export const isWebSocketUpgrade = (request: Request) =>
  request.headers.get('Upgrade')?.toLowerCase() === 'websocket';

import { io, Socket } from 'socket.io-client';
import { getSocketToken, getSocketUrl } from './api';

let socket: Socket | null = null;
let connection: Promise<Socket> | null = null;
let socketGeneration = 0;

export async function connectSocket() {
  if (socket?.connected) return socket;
  if (connection) return connection;
  const generation = socketGeneration;
  const pending = getSocketToken().then((token) => new Promise<Socket>((resolve, reject) => {
    const client = io(getSocketUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    const timeout = setTimeout(() => {
      client.disconnect();
      reject(new Error('Could not connect to the live game server.'));
    }, 10000);
    client.once('connect', () => {
      clearTimeout(timeout);
      if (generation !== socketGeneration) {
        client.disconnect();
        reject(new Error('Live connection was cancelled.'));
        return;
      }
      socket = client;
      resolve(client);
    });
    client.once('connect_error', (error) => {
      clearTimeout(timeout);
      client.disconnect();
      reject(error);
    });
  })).finally(() => {
    if (connection === pending) connection = null;
  });
  connection = pending;
  return pending;
}

export function getConnectedSocket() {
  return socket;
}

export function disconnectSocket() {
  socketGeneration += 1;
  socket?.disconnect();
  socket = null;
  connection = null;
}

export function emitWithAck<T>(client: Socket, event: string, payload: object) {
  return new Promise<T>((resolve, reject) => {
    client.timeout(5000).emit(event, payload, (error: Error | null, response: { ok: boolean; error?: string } & T) => {
      if (error) return reject(new Error('The server did not respond. Please try again.'));
      if (!response.ok) return reject(new Error(response.error || 'The server rejected this action.'));
      resolve(response);
    });
  });
}

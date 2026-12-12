/** The WebSocket door to the friend rooms, on the chain server's port at /play. It never touches the operator key. */
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";

import { clientIp } from "./limits";
import { createRooms } from "./rooms";

type Socket = {
  send: (data: string) => void;
  close: () => void;
  terminate: () => void;
  ping: () => void;
  readyState: number;
  on: (event: string, cb: (arg?: unknown) => void) => void;
};
type SocketServer = { handleUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer, cb: (ws: Socket) => void) => void };
// ws comes without types here; only these few calls are used
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { WebSocketServer } = require("ws") as { WebSocketServer: new (options: object) => SocketServer };

const MAX_MESSAGE_BYTES = 512;
const MAX_SOCKETS = 120;
const MAX_PER_IP = 8;
/** 15 state messages a second is normal; far past that is a flood */
const MAX_PER_SECOND = 90;
const PING_MS = 25_000;

export function attachRelay(server: Server, allowedOrigins: Set<string>): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const rooms = createRooms();
  const perIp = new Map<string, number>();
  let sockets = 0;

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const ip = clientIp(req.headers, req.socket.remoteAddress);
    const here = perIp.get(ip) ?? 0;
    const path = (req.url ?? "").split("?")[0];
    if (path !== "/play" || !allowedOrigins.has(req.headers.origin ?? "") || sockets >= MAX_SOCKETS || here >= MAX_PER_IP) {
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets += 1;
      perIp.set(ip, here + 1);
      let alive = true;
      let second = 0;
      let count = 0;
      const client = {
        send: (msg: Record<string, unknown>) => {
          if (ws.readyState === 1) ws.send(JSON.stringify(msg));
        },
      };
      const ping = setInterval(() => {
        if (!alive) return ws.terminate();
        alive = false;
        ws.ping();
      }, PING_MS);
      ws.on("pong", () => {
        alive = true;
      });
      ws.on("message", (data) => {
        const now = Math.floor(Date.now() / 1000);
        if (now !== second) {
          second = now;
          count = 0;
        }
        if (++count > MAX_PER_SECOND) return ws.close();
        try {
          rooms.handle(client, JSON.parse(String(data)));
        } catch {
          // not JSON: ignore it
        }
      });
      ws.on("error", () => ws.terminate());
      ws.on("close", () => {
        clearInterval(ping);
        rooms.leave(client);
        sockets -= 1;
        const left = (perIp.get(ip) ?? 1) - 1;
        if (left > 0) perIp.set(ip, left);
        else perIp.delete(ip);
      });
    });
  });
}

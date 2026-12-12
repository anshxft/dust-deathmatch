/**
 * Friend rooms: who is in which room and what gets passed to whom. No chain, no keys, nothing kept on disk.
 * Matches played here are practice: a relay cannot check a hit, so they are never recorded on-chain.
 */
export const MAX_PEERS = 4;
const MAX_ROOMS = 50;
const MAX_DAMAGE = 200;
const NAME_LEN = 16;
/** deaths kept for late joiners; a round ends at 15 kills, so this is plenty */
const MAX_DEATHS = 100;
/** a finished match frees the clock and forgets its deaths, so the same room can play again */
const ROUND_SEC = 600;
/** the friends mode's kill limit (src/game/lobbyConfig.ts) */
const KILL_LIMIT = 15;
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const MAP_NAMES: Record<string, string> = { sand: "Dust Gulch", snow: "Silver Creek" };

export type Client = { send: (msg: Record<string, unknown>) => void };
type Death = { from: string; by: string; head: boolean };
type Room = { code: string; map: string; startedAt: number | null; deaths: Death[]; peers: Map<string, { client: Client; name: string }> };
type Seat = { room: Room; id: string };

const num = (v: unknown, limit: number) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit ? v : null);

export function createRooms({ now = Date.now, rand = Math.random }: { now?: () => number; rand?: () => number } = {}) {
  const rooms = new Map<string, Room>();
  const seats = new Map<Client, Seat>();
  let nextId = 0;

  const others = (seat: Seat, msg: Record<string, unknown>) => {
    for (const [id, p] of seat.room.peers) if (id !== seat.id) p.client.send(msg);
  };
  const endRound = (room: Room) => {
    room.startedAt = null;
    room.deaths = [];
  };
  const elapsed = (room: Room) => {
    if (room.startedAt !== null && now() - room.startedAt >= ROUND_SEC * 1000) endRound(room);
    return room.startedAt === null ? null : Math.floor((now() - room.startedAt) / 1000);
  };

  const newCode = () => {
    for (let tries = 0; ; tries++) {
      let code = "";
      for (let i = 0; i < 4; i++) code += LETTERS[Math.floor(rand() * LETTERS.length)];
      if (tries > 20) code = code.slice(0, 3) + LETTERS[tries % LETTERS.length];
      if (!rooms.has(code)) return code;
    }
  };

  const leave = (client: Client) => {
    const seat = seats.get(client);
    if (!seat) return;
    seats.delete(client);
    seat.room.peers.delete(seat.id);
    if (seat.room.peers.size === 0) rooms.delete(seat.room.code);
    else others(seat, { t: "left", id: seat.id });
  };

  const join = (client: Client, msg: Record<string, unknown>) => {
    const refuse = (message: string) => client.send({ t: "error", message });
    leave(client);
    const name = (typeof msg.name === "string" ? msg.name : "").replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, NAME_LEN) || "Player";
    const map = typeof msg.map === "string" && msg.map in MAP_NAMES ? msg.map : "snow";
    const wanted = typeof msg.room === "string" ? msg.room.trim().toUpperCase().slice(0, 4) : "";
    let room = wanted ? rooms.get(wanted) : undefined;
    if (wanted && !room) return refuse("No room has that code");
    if (!room) {
      if (rooms.size >= MAX_ROOMS) return refuse("Every room is busy, try again shortly");
      room = { code: newCode(), map, startedAt: null, deaths: [], peers: new Map() };
      rooms.set(room.code, room);
    }
    if (room.map !== map) return refuse(`That room plays ${MAP_NAMES[room.map]}. Pick that map, then join again`);
    if (room.peers.size >= MAX_PEERS) return refuse("That room is full");
    const id = `net-${++nextId}`;
    const peers = [...room.peers].map(([peerId, p]) => ({ id: peerId, name: p.name }));
    room.peers.set(id, { client, name });
    const seat = { room, id };
    seats.set(client, seat);
    const since = elapsed(room);
    client.send({ t: "joined", room: room.code, you: id, peers, elapsed: since, deaths: room.deaths });
    others(seat, { t: "peer", id, name });
  };

  const handle = (client: Client, raw: unknown) => {
    if (!raw || typeof raw !== "object") return;
    const msg = raw as Record<string, unknown>;
    if (msg.t === "join") return join(client, msg);
    const seat = seats.get(client);
    if (!seat) return;
    const from = seat.id;
    // every message is rebuilt field by field: nothing a client adds is passed on
    if (msg.t === "start") {
      if (elapsed(seat.room) === null) seat.room.startedAt = now();
      client.send({ t: "clock", elapsed: elapsed(seat.room) });
    } else if (msg.t === "state") {
      const p = Array.isArray(msg.p) && msg.p.length === 3 ? msg.p.map((v) => num(v, 500)) : null;
      const yaw = num(msg.yaw, 1e5);
      const pitch = num(msg.pitch, 10);
      if (!p || p.includes(null) || yaw === null || pitch === null) return;
      others(seat, { t: "state", from, p, yaw, pitch, crouch: !!msg.crouch, prone: !!msg.prone, dead: !!msg.dead });
    } else if (msg.t === "shot") {
      others(seat, { t: "shot", from });
    } else if (msg.t === "hit") {
      const dmg = num(msg.dmg, 1e6);
      const target = typeof msg.to === "string" ? seat.room.peers.get(msg.to) : undefined;
      if (dmg === null || dmg <= 0 || !target || msg.to === from) return;
      target.client.send({ t: "hit", from, dmg: Math.min(MAX_DAMAGE, Math.round(dmg)), head: !!msg.head });
    } else if (msg.t === "died") {
      if (typeof msg.by !== "string" || !seat.room.peers.has(msg.by)) return;
      const death = { from, by: msg.by, head: !!msg.head };
      if (seat.room.deaths.length < MAX_DEATHS) seat.room.deaths.push(death);
      others(seat, { t: "died", ...death });
      const kills = seat.room.deaths.filter((d) => d.by === death.by && d.from !== d.by).length;
      if (kills >= KILL_LIMIT) endRound(seat.room);
    }
  };

  return { handle, leave };
}

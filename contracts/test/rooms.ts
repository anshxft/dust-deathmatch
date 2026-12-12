import { expect } from "chai";
import { createRooms, MAX_PEERS } from "../scripts/rooms";

type Msg = Record<string, unknown>;
const client = () => {
  const got: Msg[] = [];
  return { got, send: (m: Msg) => got.push(m), last: () => got[got.length - 1] };
};
const setup = () => {
  let time = 1000;
  const rooms = createRooms({ now: () => time, rand: () => 0.5 });
  const join = (name: string, room = "", map = "snow") => {
    const c = client();
    rooms.handle(c, { t: "join", room, name, map });
    return c;
  };
  return { rooms, join, tick: (ms: number) => (time += ms) };
};

describe("friend rooms", () => {
  it("opens a room with a code and lets a friend in", () => {
    const { join } = setup();
    const a = join("Ann");
    const code = a.got[0].room as string;
    expect(code).to.match(/^[A-Z2-9]{4}$/);
    const b = join("Bo", code.toLowerCase());
    expect(b.got[0]).to.deep.include({ t: "joined", room: code, peers: [{ id: a.got[0].you, name: "Ann" }] });
    expect(a.last()).to.deep.equal({ t: "peer", id: b.got[0].you, name: "Bo" });
  });

  it("refuses an unknown code, another map and a full room", () => {
    const { join } = setup();
    expect(join("x", "ZZZZ").got[0].t).to.equal("error");
    const code = join("host").got[0].room as string;
    expect(join("y", code, "sand").got[0].message).to.match(/Silver Creek/);
    for (let i = 1; i < MAX_PEERS; i++) join(`p${i}`, code);
    expect(join("late", code).got[0].message).to.match(/full/);
  });

  it("relays a hit only to its target, with the damage kept in bounds", () => {
    const { rooms, join } = setup();
    const a = join("a");
    const b = join("b", a.got[0].room as string);
    const c = join("c", a.got[0].room as string);
    const before = c.got.length;
    rooms.handle(a, { t: "hit", to: b.got[0].you, dmg: 99999, head: 1 });
    expect(b.last()).to.deep.equal({ t: "hit", from: a.got[0].you, dmg: 200, head: true });
    expect(c.got.length).to.equal(before);
  });

  it("passes state and deaths on under the sender's own id, dropping junk", () => {
    const { rooms, join } = setup();
    const a = join("a");
    const b = join("b", a.got[0].room as string);
    rooms.handle(a, { t: "state", p: [1, 2, 3], yaw: 1, pitch: 0, crouch: false, prone: false, dead: false, from: "forged", extra: "x" });
    expect(b.last()).to.deep.equal({ t: "state", from: a.got[0].you, p: [1, 2, 3], yaw: 1, pitch: 0, crouch: false, prone: false, dead: false });
    const n = b.got.length;
    rooms.handle(a, { t: "state", p: [1, Infinity, 3], yaw: 1, pitch: 0 });
    rooms.handle(a, { t: "nonsense" });
    expect(b.got.length).to.equal(n);
    rooms.handle(b, { t: "died", by: a.got[0].you, head: false });
    expect(a.last()).to.deep.equal({ t: "died", from: b.got[0].you, by: a.got[0].you, head: false });
  });

  it("tells a late joiner who has already fallen", () => {
    const { rooms, join } = setup();
    const a = join("a");
    const b = join("b", a.got[0].room as string);
    rooms.handle(b, { t: "died", by: a.got[0].you, head: true });
    const c = join("c", a.got[0].room as string);
    expect(c.got[0].deaths).to.deep.equal([{ from: b.got[0].you, by: a.got[0].you, head: true }]);
  });

  it("starts clean once a round is won or timed out", () => {
    const { rooms, join, tick } = setup();
    const a = join("a");
    const code = a.got[0].room as string;
    const b = join("b", code);
    rooms.handle(a, { t: "start" });
    for (let i = 0; i < 15; i++) rooms.handle(b, { t: "died", by: a.got[0].you, head: false });
    const c = join("c", code);
    expect([c.got[0].deaths, c.got[0].elapsed]).to.deep.equal([[], null]);

    rooms.handle(a, { t: "start" });
    rooms.handle(b, { t: "died", by: a.got[0].you, head: false });
    tick(600_000);
    expect(join("d", code).got[0].deaths).to.deep.equal([]);
  });

  it("shares one match clock, and forgets an empty room", () => {
    const { rooms, join, tick } = setup();
    const a = join("a");
    const code = a.got[0].room as string;
    rooms.handle(a, { t: "start" });
    tick(30_000);
    const b = join("b", code);
    expect(b.got[0].elapsed).to.equal(30);
    rooms.leave(b);
    expect(a.last()).to.deep.equal({ t: "left", id: b.got[0].you });
    rooms.leave(a);
    expect(join("c", code).got[0].t).to.equal("error");
  });
});

// Measures a server with two players in a room of their own:
// npm run measure -- wss://spacegame.lichtminuten-gamy.workers.dev [seconds]
// Behind a proxy set NODE_USE_ENV_PROXY=1. Ends with an error if they do not see each other.
import { Phone, roomScene, STILL } from "./phone";

const [url = "ws://localhost:8787", seconds = "20"] = process.argv.slice(2);
const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = Array.from({ length: 6 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
const spread = (all: number[]) => {
  const v = all.toSorted((a, b) => a - b);
  const at = (share: number) => `${v[Math.floor((v.length - 1) * share)].toFixed(1)} ms`;
  return `median ${at(0.5)}, 99 % ${at(0.99)}, most ${at(1)}`;
};

const phones = [new Phone("Ada"), new Phone("Ben")];
const start = performance.now();
for (const p of phones) await p.join(`${url}/room/${code}`);
for (const p of phones) {
  const refused = () => p.client.room().refused;
  await p.until("in the room with the other", () => refused() !== undefined || p.client.view()?.ships.length === 1, 20);
  if (refused() !== undefined) throw new Error(`refused: ${refused()}; the versions differ? here ${roomScene().version}`);
}
console.log(`room ${code}, both see each other after ${(performance.now() - start).toFixed(0)} ms`);
phones.forEach((p) => (p.gaps.length = 0));
const ahead: number[] = [];
const watch = setInterval(() => ahead.push(phones[0].client.room().aheadS * 1000), 100);
phones[0].client.undock();
phones[0].controls = { ...STILL, throttle: 0.5, yaw: 0.4 };
await new Promise((r) => setTimeout(r, Number(seconds) * 1000));
clearInterval(watch);
console.log(`packets:       ${spread(phones[0].gaps)} apart (${phones[0].gaps.length})`);
console.log(`own ship ahead: ${spread(ahead)}`);
phones.forEach((p) => p.leave());

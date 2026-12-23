// Measures a server: npm run measure -- wss://spacegame.lichtminuten-gamy.workers.dev [seconds]
// Two connections in a room of their own, 20 messages a second each, like two phones.
const [url = "ws://localhost:8787", seconds = "20"] = process.argv.slice(2);
const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = Array.from({ length: 6 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");

const join = () => new Promise<WebSocket>((done, fail) => {
  const s = new WebSocket(`${url}/room/${code}`);
  s.binaryType = "arraybuffer";
  s.onopen = () => done(s);
  s.onerror = () => fail(new Error(`no connection to ${url}`));
});
const spread = (all: number[]) => {
  const v = all.toSorted((a, b) => a - b);
  return ["min", v[0], "median", v[Math.floor(v.length / 2)], "99 %", v[Math.floor(v.length * 0.99)], "max", v.at(-1)]
    .map((x) => (typeof x === "number" ? `${x.toFixed(1)} ms` : x)).join(" ");
};

const start = performance.now();
const players = [await join(), await join()];
console.log(`room ${code}, connected in ${(performance.now() - start).toFixed(0)} ms`);
const echo: number[] = [];
const ticks: number[] = [];
players[0].onmessage = ({ data }) => {
  if (typeof data === "string") echo.push(performance.now() - Number(data));
  else ticks.push(performance.now());
};
const talk = setInterval(() => players.forEach((p) => p.send(String(performance.now()))), 50);
setTimeout(() => {
  clearInterval(talk);
  players.forEach((p) => p.close());
  if (!echo.length || ticks.length < 2) throw new Error("connected, but nothing came back");
  console.log(`there and back:  ${spread(echo)}`);
  console.log(`between packets: ${spread(ticks.slice(1).map((t, i) => t - ticks[i]))} (${ticks.length} packets)`);
}, Number(seconds) * 1000);

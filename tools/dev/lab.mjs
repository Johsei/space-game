// What test flights on real phones have found (page "Messflug", AP-44), newest first.
//
//   node tools/dev/lab.mjs [how many] [--json]
const host = process.env.LAB ?? "https://spacegame.lichtminuten-gamy.workers.dev";
const many = process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 5;
const { reports } = await (await fetch(`${host}/lab?n=${many}`)).json();
if (process.argv.includes("--json")) console.log(JSON.stringify(reports, null, 1));
else for (const { at, report: r } of reports) {
  const d = r.device ?? {};
  console.log(`\n${new Date(at).toISOString().slice(0, 16)}  ${d.os} ${d.version} ${d.browser} ${d.gpu} ${d.backend ?? ""} ${d.losses ? `${d.losses} lost` : ""}  ${r.level} ${r.width}x${r.height}${r.hz ? `  ${Math.round(r.hz)} Hz${r.hz < 45 ? " (saves power)" : ""}` : ""}  build ${r.build}`);
  if (d.why?.length || d.lost) console.log(`lost: "${(d.why ?? []).join(" ")}" ${JSON.stringify(d.lost ?? {})}`);
  const scenes = r.scenes ?? [];
  const row = (name, of) => console.log(name.padEnd(14) + scenes.map((s) => String(of(s) ?? "").padStart(9)).join(""));
  if (scenes.length) {
    row("", (s) => s.scene);
    for (const key of ["ms", "scripts", "draws"]) row(key, (s) => s[key]);
    row("gauge chip", (s) => s.gauge?.chip);
    row("gauge scripts", (s) => s.gauge?.scripts);
    row("fps", (s) => s.pace?.fps);
    row("slowest 1 %", (s) => s.pace?.low);
    row("left out", (s) => s.skipped);
    for (const part of new Set(scenes.flatMap((s) => Object.keys(s.parts)))) row(`- ${part}`, (s) => s.parts[part]);
  }
  const works = new Set(scenes.flatMap((s) => Object.entries(s.work ?? {}).filter(([, ms]) => ms >= 0.2).map(([k]) => k)));
  for (const part of works) row(`scripts ${part}`, (s) => s.work?.[part]);
  for (const s of scenes) if (s.worst?.length) console.log(`longest waits, ${s.scene}: ${s.worst.map((w) => `${w.ms} ms after ${w.s} s (scripts ${w.scripts})`).join(", ")}`);
  if (r.profile) console.log(`profile: ${JSON.stringify(r.profile)}`);
  if (r.stutter) console.log(`stutters in play: ${JSON.stringify(r.stutter)}`);
  for (const h of r.heat ?? []) console.log(`${String(Math.round(h.s)).padStart(5)} s  ${h.ms} ms  ${h.fps} fps`);
}
if (!reports.length) console.log("nothing yet");

// Synthetic COMTRADE (1999, ASCII) records for browser tests that need a
// chosen sampling rate, duration and start instant -- e.g. the Event
// Reconstruction mixed-rate scenario (5 kHz / 200 ms, 20 Hz / 60 s,
// 1 Hz / 300 s). Test data only: a sine per analog channel, plus optional
// digital channels (see `digital` below). Each call returns the CFG/DAT pair as Buffers for
// `setInputFiles`.
//
//   syntheticComtrade({
//     station: "STN_FAST", date: "06/03/2026", startClock: "10:00:00.000000",
//     rateHz: 5000, durationS: 0.2,
//     channels: [{ name: "VA", unit: "V", phase: "A", amplitude: 100, frequencyHz: 50 }],
//   Optional per channel `side`: the COMTRADE primary/secondary marker ("P" default, "S", or "" for undeclared).
//   Optional `digital: [{ name, toggleAtS }]`: a digital channel that is 0 and changes to 1 at `toggleAtS`
//   (omitted or null: it never changes, i.e. a "Never Triggered" / "Spare" candidate).
//   })

function clockToSeconds(clock) {
  const [h, m, s] = clock.split(":");
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

function secondsToClock(t) {
  const hh = String(Math.floor(t / 3600)).padStart(2, "0");
  const mm = String(Math.floor((t % 3600) / 60)).padStart(2, "0");
  const ss = (t % 60).toFixed(6).padStart(9, "0");
  return `${hh}:${mm}:${ss}`;
}

function syntheticComtrade({ station, date = "06/03/2026", startClock, triggerClock = startClock, rateHz, durationS, channels, digital = [] }) {
  const sampleCount = Math.round(rateHz * durationS) + 1;
  const scale = channels.map((c) => (c.amplitude || 1) / 30000);
  const cfgLines = [
    `${station},SYNTH_DEV,1999`,
    `${channels.length + digital.length},${channels.length}A,${digital.length}D`,
    ...channels.map((c, i) =>
      `${i + 1},${c.name},${c.phase || ""},,${c.unit},${scale[i]},0.0,0,-32767,32767,1.0,1.0,${c.side === undefined ? "P" : c.side}`),
    ...digital.map((d, i) => `${i + 1},${d.name},,,0`),
    "50",
    "1",
    `${rateHz},${sampleCount}`,
    `${date},${startClock}`,
    `${date},${triggerClock}`,
    "ASCII",
    "1.0",
  ];
  const datLines = [];
  for (let n = 0; n < sampleCount; n++) {
    const t = n / rateHz;
    // `onsetS` (optional): the sine is zero before this instant -- a component that appears after an event.
    // `decayPerS` (optional): exponential decay rate alpha [1/s] of the sine's amplitude after `onsetS` (a ringdown).
    // `components` (optional): several such sines summed, each `{ amplitude, frequencyHz, onsetS, decayPerS }`; the channel's
    // `amplitude` must then be the sum of theirs so the integers stay in range.
    const sine = (f, onset, decay, phase) => (onset !== undefined && t < onset ? 0
      : Math.sin(2 * Math.PI * f * t + (phase || 0)) * Math.exp(-(decay || 0) * Math.max(0, t - (onset || 0))));
    const raw = channels.map((c) =>
      (c.components
        ? Math.round(c.components.reduce((sum, k) => sum + (k.amplitude / c.amplitude) * sine(k.frequencyHz, k.onsetS, k.decayPerS), 0) * 30000)
        : (c.onsetS !== undefined && t < c.onsetS ? 0
          : Math.round(sine(c.frequencyHz || 50, c.onsetS, c.decayPerS, c.phaseShiftRad) * 30000))));
    const bits = digital.map((d) => (d.toggleAtS !== undefined && d.toggleAtS !== null && t >= d.toggleAtS ? 1 : 0));
    datLines.push([n + 1, Math.round(t * 1e6), ...raw, ...bits].join(","));
  }
  return {
    cfg: Buffer.from(cfgLines.join("\r\n") + "\r\n", "latin1"),
    dat: Buffer.from(datLines.join("\r\n") + "\r\n", "latin1"),
  };
}

module.exports = { syntheticComtrade, clockToSeconds, secondsToClock };

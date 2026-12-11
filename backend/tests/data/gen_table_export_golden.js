// Generates backend/tests/data/table_export_golden_vectors.json by running the REAL frontend/table-format.js under Node (Table Page Redesign S6).
//
//   node backend/tests/data/gen_table_export_golden.js          writes the JSON
//   node backend/tests/data/gen_table_export_golden.js --check  exits 1 when the committed JSON differs from what table-format.js now produces
//
// The Python export formatter (app/services/table_export_format.py) must write a finite number exactly as the Table shows it and must agree with the browser's
// Intl on the whole-second wall clock and UTC offset it uses for absolute timestamps. The expected values here come from the JavaScript engine itself, not from
// Python. All data is synthetic: seeded pseudo-random doubles (written as hexadecimal bit patterns so no JSON number round-trip is involved) and fixed instants.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const root = path.resolve(__dirname, "..", "..", "..");
const source = fs.readFileSync(path.join(root, "frontend", "table-format.js"), "utf8");

let zone = "Asia/Kuala_Lumpur";
const sandbox = {
    Intl, Math, Number, String, Object, Map, WeakMap, Date,
    wwDisplayTimezone: () => zone,
    wwDisplayWallClockFormatter: () => new Intl.DateTimeFormat("en-US", {
        timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }),
};
vm.createContext(sandbox);
vm.runInContext(source + "\nthis.wwTpFmtValue = wwTpFmtValue; this.wwTpFmtWallClock = wwTpFmtWallClock;", sandbox);

// ---- numbers -------------------------------------------------------------------------------------------------------------------------------------
function hexOf(value) {
    const buffer = Buffer.alloc(8);
    buffer.writeDoubleBE(value);
    return buffer.toString("hex");
}

let seed = 0x9e3779b9;
function next() {                                   // xorshift32: deterministic, no Math.random
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5; seed >>>= 0;
    return seed;
}
function randomDouble() {
    const buffer = Buffer.alloc(8);
    buffer.writeUInt32BE(next(), 0);
    buffer.writeUInt32BE(next(), 4);
    return buffer.readDoubleBE(0);
}

const fixed = [
    0, -0, 1, -1, 0.1, 0.2, 0.30000000000000004, 12.7, 12.700000000000001, -12.700000000000001, 1e-7, -3.25e-7, 1e-6, 0.000001, 1.5e-5, 123456.789,
    1e15, 1e16, 1.2345678901234567e16, 1e20, 1e21, 1.5e21, 123456789012345680000, 1e22, 1e100, 1e300, 1.7976931348623157e308, 2.2250738585072014e-308,
    5e-324, -5e-324, 4.35, 0.5, 100, 1000000, 9007199254740991, 9007199254740992, 2 ** 53 + 2, 0.1 + 0.7, 1 / 3, 2 / 3, Math.PI, Math.E, 50, 49.99, 11.5,
    -0.000001, -1e-7, 999999999999999900000, 1e21 - 1e5,
];
const numbers = [];
for (const value of fixed) numbers.push({ bits: hexOf(value), text: sandbox.wwTpFmtValue(value, null).text });
let produced = 0;
while (produced < 1500) {
    const value = randomDouble();
    if (!Number.isFinite(value)) continue;
    numbers.push({ bits: hexOf(value), text: sandbox.wwTpFmtValue(value, null).text });
    produced += 1;
}
// ordinary engineering magnitudes: a decimal scaled from an integer the way a recorder's raw counts are
for (let i = 0; i < 800; i += 1) {
    const value = (next() % 2000001 - 1000000) * (next() % 7 === 0 ? 0.001 : 0.0125) + (next() % 3) * 1e-3;
    numbers.push({ bits: hexOf(value), text: sandbox.wwTpFmtValue(value, null).text });
}
const tokens = ["nan", "pos_inf", "neg_inf", "invalid", "missing"].map((state) => ({ state, text: sandbox.wwTpFmtValue(null, state).text }));

// ---- wall clock ----------------------------------------------------------------------------------------------------------------------------------
const zones = ["Asia/Kuala_Lumpur", "UTC", "America/New_York", "Europe/London", "Australia/Lord_Howe", "Asia/Kolkata", "Asia/Kathmandu", "America/St_Johns",
    "Pacific/Auckland", "Europe/Berlin"];
const instants = [0, 951782400, 1583020800, 1772762700, 1772791500, 1710054000, 1710054000 - 1, 1710054000 + 3600, 1730614800, 1730614800 - 1, 1730614800 + 1,
    1743260400 - 1, 1743260400, 1761451200 - 1, 1761451200, 1774800000, 1790000000, 1893455999, 1893456000, 2000000000, -1, -86400, -1000000000];
const wall = [];
for (const name of zones) {
    zone = name;
    for (const epoch of instants) {
        const clock = sandbox.wwTpFmtWallClock(epoch);
        const parts = {};
        for (const part of sandbox.wwDisplayWallClockFormatter().formatToParts(new Date(epoch * 1000))) parts[part.type] = part.value;
        const offset = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) / 1000 - epoch;
        wall.push({ zone: name, epoch_s: epoch, date: clock.date, clock: clock.clock, offset_s: offset });
    }
}

const output = {
    source_sha256: crypto.createHash("sha256").update(source.replace(/\r\n/g, "\n")).digest("hex"),
    note: "Generated by gen_table_export_golden.js from frontend/table-format.js. Synthetic values only.",
    numbers, tokens, wall,
};
const text = JSON.stringify(output) + "\n";
const target = path.join(__dirname, "table_export_golden_vectors.json");
if (process.argv.includes("--check")) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) { console.error("table_export_golden_vectors.json is out of date with frontend/table-format.js"); process.exit(1); }
    console.log("golden vectors up to date");
} else {
    fs.writeFileSync(target, text);
    console.log("wrote " + target + " (" + numbers.length + " numbers, " + wall.length + " wall-clock instants)");
}

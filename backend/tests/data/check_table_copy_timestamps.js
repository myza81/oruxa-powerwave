// Runs the REAL frontend/table-format.js under Node against backend/tests/data/table_copy_timestamp_vectors.json (the backend's own S6 timestamp text) and exits 1 on
// any difference. The comparison itself is browser-tests/support/copy_timestamp_check.js, the same code the browser specification runs in Chromium, Firefox and WebKit.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..", "..", "..");
const { checkVectors, checkInstantParity } = require(path.join(root, "browser-tests", "support", "copy_timestamp_check.js"));
const vectors = JSON.parse(fs.readFileSync(path.join(__dirname, "table_copy_timestamp_vectors.json"), "utf8"));

let zone = "Asia/Kuala_Lumpur";
const sandbox = {
    Intl, Math, Number, String, Object, Map, WeakMap, Date, Error, RegExp, Array, JSON,
    wwDisplayTimezone: () => zone,
    wwDisplayWallClockFormatter: () => new Intl.DateTimeFormat("en-US", {
        timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }),
    setZone: (value) => { zone = value; },
    vectors,
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, "frontend", "table-format.js"), "utf8"), sandbox);
const result = vm.runInContext(`(${checkVectors.toString()})(vectors, setZone)`, sandbox);
const instants = vm.runInContext(`(${checkInstantParity.toString()})(setZone)`, sandbox);
console.log(JSON.stringify({ compared: result.compared, failures: result.failures, skewedZones: result.skewedZones, instantsCompared: instants.compared, instantFailures: instants.failures }));
process.exit(result.failures.length === 0 && result.compared > 1000 && instants.failures.length === 0 && instants.compared > 5000 ? 0 : 1);

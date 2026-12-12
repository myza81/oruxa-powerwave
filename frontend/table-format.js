// Table value and timestamp text (Table Page Redesign, Slice S3). Pure functions: no DOM, no request, no state beyond two small caches.
//
// A classic script loaded by index.html before table-workspace.js. The shared display-timezone mechanism (DEC-122 / DEC-220 Amendment 1:
// wwDisplayTimezone() and wwDisplayWallClockFormatter(), declared by index.html's main script) is the ONLY timezone authority used here;
// the Table adds no timezone rule, no second formatter and no time-reference selector.
//
// VALUES (owner decisions O-3 and O-4, 2026-12-05)
//   * A finite number is shown as its shortest round-trip text -- JavaScript's String(number), the same shortest text that parses back to
//     the stored double -- with no decimal-precision control, no rounding and no significant-digit limit. Floating-point representation
//     artefacts (12.700000000000001) are therefore visible by decision; that is subject to owner UAT, and the displayed digits are the
//     stored value's, not a claim about instrument accuracy. The lossy waveform formatter (wwFormatEngineeringValue) is never used.
//   * A cell that is not a finite number carries an explicit state from the backend; the text is chosen here:
//         nan -> "NaN"    pos_inf -> "Inf"    neg_inf -> "-Inf"    invalid (unknown classification) -> "N/A"    missing -> "" (empty cell)
//     A valid zero is "0" and is never confused with any of them.
//
// TIMESTAMPS (owner decision O-5, 2026-12-05)
//   A row's native timestamp is origin + elapsed_ns, kept as integers: `origin_epoch_s` and `origin_frac_ns` (separate, so each is a safe
//   JavaScript integer) plus the row's `elapsed_ns` (an integer below 2**53). Nothing here goes through a floating-point epoch or
//   Date-millisecond precision except the WHOLE-SECOND instant handed to Intl, which a double holds exactly; the fraction is formatted from
//   the integer nanoseconds and TRUNCATED, never rounded, so a shown timestamp is never later than the native one.
//   * absolute     the canonical UTC instant in the display timezone; one date in the header when the recording stays within one calendar
//                  date there, otherwise `YYYY-MM-DD HH:mm:ss.fraction` in the cell.
//   * time_of_day  `HH:mm:ss.fraction`, wrapping at midnight exactly as the existing Table does; no date exists and none is shown.
//   * elapsed      seconds since the recording's own origin; a recorder clock with an unverified time basis is NOT turned into an absolute
//                  time (no date or timezone is manufactured) and the header says so.
//   Fraction digits: the fewest that write every native timestamp exactly, but never more than microseconds (the resolution of a stored
//   start time) unless the recording's own sample spacing is finer -- then only as many as keep neighbouring native timestamps apart.
//   One digit count per recording, so the column is consistent, and no two distinct native timestamps ever look the same.

const WW_TP_FMT_STATE_TEXT = Object.freeze({ nan: "NaN", pos_inf: "Inf", neg_inf: "-Inf", invalid: "N/A", missing: "" });
const WW_TP_FMT_STATE_TITLE = Object.freeze({
    nan: "Native sample present; the stored value is Not a Number",
    pos_inf: "Native sample present; the stored value is positive infinity",
    neg_inf: "Native sample present; the stored value is negative infinity",
    invalid: "Native sample present; the value is not a valid number and its classification is unknown",
    missing: "",
});
const WW_TP_FMT_NS_PER_SECOND = 1000000000;
const WW_TP_FMT_NS_PER_DAY = 86400 * WW_TP_FMT_NS_PER_SECOND;

// -> { text, state }  state is null for a finite number, otherwise the backend's state name (a recognised one, or "invalid").
function wwTpFmtValue(value, state) {
    if (state) {
        const known = Object.prototype.hasOwnProperty.call(WW_TP_FMT_STATE_TEXT, state) ? state : "invalid";
        return { text: WW_TP_FMT_STATE_TEXT[known], state: known };
    }
    if (value === null || value === undefined) return { text: WW_TP_FMT_STATE_TEXT.invalid, state: "invalid" };   // null without a state: known invalid, never zero
    return { text: String(value), state: null };
}

function wwTpFmtStateTitle(state) {
    return WW_TP_FMT_STATE_TITLE[state] || "";
}

function wwTpFmtPad(value, width) {
    return String(value).padStart(width, "0");
}

// ---- Fraction digits ---------------------------------------------------------------------------------------------------------------
function wwTpFmtFractionDigits(meta) {
    const exact = Math.max(0, Math.min(9, meta.fraction_digits_exact | 0));
    if (exact <= 6) return exact;
    const step = meta.min_step_ns;
    const needed = step && step > 0 ? 9 - (String(step).length - 1) : 0;   // 10^(9-needed) <= step: truncation cannot merge two neighbours
    return Math.min(exact, Math.max(6, Math.min(9, needed)));
}

function wwTpFmtFraction(fractionNs, digits) {
    return digits > 0 ? "." + wwTpFmtPad(fractionNs, 9).slice(0, digits) : "";
}

// ---- Wall-clock parts in the display timezone (the shared formatter; one cached entry per whole second) --------------------------------
const wwTpFmtWallCache = { zone: null, map: new Map() };
const WW_TP_FMT_WALL_CACHE_MAX = 512;

// -> { date: "YYYY-MM-DD", clock: "HH:mm:ss" } for a whole-second epoch instant, in wwDisplayTimezone().
function wwTpFmtWallClock(epochSeconds) {
    const zone = wwDisplayTimezone();
    if (wwTpFmtWallCache.zone !== zone) { wwTpFmtWallCache.zone = zone; wwTpFmtWallCache.map.clear(); }
    let entry = wwTpFmtWallCache.map.get(epochSeconds);
    if (!entry) {
        const parts = {};
        for (const part of wwDisplayWallClockFormatter().formatToParts(new Date(epochSeconds * 1000))) parts[part.type] = part.value;
        entry = { date: parts.year + "-" + parts.month + "-" + parts.day, clock: parts.hour + ":" + parts.minute + ":" + parts.second };
        if (wwTpFmtWallCache.map.size >= WW_TP_FMT_WALL_CACHE_MAX) wwTpFmtWallCache.map.clear();
        wwTpFmtWallCache.map.set(epochSeconds, entry);
    }
    return entry;
}

// origin + elapsed, in whole seconds and a nanosecond remainder (both safe integers).
function wwTpFmtAbsoluteParts(meta, elapsedNs) {
    const total = meta.origin_frac_ns + elapsedNs;
    const carry = Math.floor(total / WW_TP_FMT_NS_PER_SECOND);
    return { epochSeconds: meta.origin_epoch_s + carry, fractionNs: total - carry * WW_TP_FMT_NS_PER_SECOND };
}

// ---- The timeline formatter of one recording ---------------------------------------------------------------------------------------
// -> {
//      kind, digits, spansDates,
//      format(elapsedNs, opts) -> the cell text            (opts.digits overrides the digit count, e.g. 9 for a future full-precision copy)
//      headerSub   one short line under the "Timestamp" header (the date and zone, or the time basis)
//      headerTitle the tooltip naming the basis
//    }
// Cached per metadata object and display timezone; a new response with a different revision brings a new object.
const wwTpFmtTimelineCache = new WeakMap();

function wwTpFmtTimeline(meta) {
    const zone = wwDisplayTimezone();
    const cached = wwTpFmtTimelineCache.get(meta);
    if (cached && cached.zone === zone) return cached.timeline;
    const timeline = wwTpFmtBuildTimeline(meta, zone);
    wwTpFmtTimelineCache.set(meta, { zone, timeline });
    return timeline;
}

function wwTpFmtBuildTimeline(meta, zone) {
    const digits = wwTpFmtFractionDigits(meta);
    if (meta.kind === "absolute") {
        const hasRows = meta.elapsed_ns_min !== null && meta.elapsed_ns_min !== undefined;
        const first = wwTpFmtWallClock(wwTpFmtAbsoluteParts(meta, hasRows ? meta.elapsed_ns_min : 0).epochSeconds);
        const last = wwTpFmtWallClock(wwTpFmtAbsoluteParts(meta, hasRows ? meta.elapsed_ns_max : 0).epochSeconds);
        const spansDates = first.date !== last.date;
        return {
            kind: "absolute", digits, spansDates,
            format(elapsedNs, opts) {
                const parts = wwTpFmtAbsoluteParts(meta, elapsedNs);
                const wall = wwTpFmtWallClock(parts.epochSeconds);
                return (spansDates ? wall.date + " " : "") + wall.clock + wwTpFmtFraction(parts.fractionNs, opts && opts.digits !== undefined ? opts.digits : digits);
            },
            headerSub: spansDates ? zone : first.date + " · " + zone,
            headerTitle: "Native sample time shown in " + zone + (spansDates ? "; the date is part of each timestamp" : "; every row is on " + first.date),
        };
    }
    if (meta.kind === "time_of_day") {
        return {
            kind: "time_of_day", digits, spansDates: false,
            format(elapsedNs, opts) {
                const total = meta.origin_time_of_day_ns + elapsedNs;
                const wrapped = ((total % WW_TP_FMT_NS_PER_DAY) + WW_TP_FMT_NS_PER_DAY) % WW_TP_FMT_NS_PER_DAY;
                const seconds = Math.floor(wrapped / WW_TP_FMT_NS_PER_SECOND);
                const clock = wwTpFmtPad(Math.floor(seconds / 3600), 2) + ":" + wwTpFmtPad(Math.floor(seconds / 60) % 60, 2) + ":" + wwTpFmtPad(seconds % 60, 2);
                return clock + wwTpFmtFraction(wrapped - seconds * WW_TP_FMT_NS_PER_SECOND, opts && opts.digits !== undefined ? opts.digits : digits);
            },
            headerSub: "Time of day · no date",
            headerTitle: "Date-neutral clock time; this recording carries no calendar date and none is shown",
        };
    }
    const unverified = meta.elapsed_reason === "clock_unverified";
    return {
        kind: "elapsed", digits, spansDates: false,
        format(elapsedNs, opts) {
            const magnitude = Math.abs(elapsedNs);
            const seconds = Math.floor(magnitude / WW_TP_FMT_NS_PER_SECOND);
            return (elapsedNs < 0 ? "-" : "") + seconds + wwTpFmtFraction(magnitude - seconds * WW_TP_FMT_NS_PER_SECOND, opts && opts.digits !== undefined ? opts.digits : digits);
        },
        headerSub: unverified ? "Elapsed (s) · clock unverified" : "Elapsed (s)",
        headerTitle: unverified
            ? "Seconds since the recording's own start. The recorder clock's time basis is unverified, so no absolute time or timezone is shown."
            : "Seconds since the recording's own start; the recording carries no clock reference",
    };
}

// ---- Canonical timestamp text (S7-5, copy) ---------------------------------------------------------------------------------------------------
// The text a COPIED timestamp carries is the S6 export's, not the abbreviated cell text: the exact canonical key, self-contained once pasted. The authority for it is
// the backend formatter (backend/app/services/table_export_format.py, TimestampFormatter); this is its frontend counterpart, proven equal to it by the golden vectors
// the backend generates (backend/tests/data/table_copy_timestamp_vectors.json) in every engine the browser specs run, so the Table, a copy and an export cannot drift.
//   absolute     YYYY-MM-DDTHH:MM:SS.fraction+HH:MM    the display timezone and the UTC offset of THAT instant (it changes across a clock change; seconds only when the
//                                                      zone's offset has them), the date in every row, exactly `fraction_digits_exact` fraction digits
//   time_of_day  HH:MM:SS.fraction  or  D<n> HH:MM:SS.fraction    the D<n> prefix (n = days from the recording's reference day) on every row when any copied row is off that day
//   elapsed      seconds from the recording's origin as an exact decimal from the integer nanoseconds
// A key that needs more fraction digits than the recording declares is refused (WwTpFmtPrecisionError), never truncated.
class WwTpFmtPrecisionError extends Error {}

function wwTpFmtCanonicalFraction(fractionNs, digits) {
    if (digits <= 0) {
        if (fractionNs) throw new WwTpFmtPrecisionError("a timestamp has a fractional second but the copy carries no fraction digits");
        return "";
    }
    const text = wwTpFmtPad(fractionNs, 9);
    if (digits < 9 && /[1-9]/.test(text.slice(digits))) throw new WwTpFmtPrecisionError("a timestamp needs more than " + digits + " fractional digits");
    return "." + text.slice(0, digits);
}

// Days since 1970-01-01 of a proleptic Gregorian calendar date, in integer arithmetic (no Date object: a year below 100 and the instant's fraction cannot interfere).
function wwTpFmtDaysFromCivil(year, month, day) {
    const y = month <= 2 ? year - 1 : year;
    const era = Math.floor(y / 400);
    const yearOfEra = y - era * 400;
    const dayOfYear = Math.floor((153 * ((month + 9) % 12) + 2) / 5) + day - 1;
    return era * 146097 + yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear - 719468;
}

// The offset text of a whole-second instant in the display timezone, from the wall clock the shared formatter gives for it: "+HH:MM" (":SS" only when non-zero).
const wwTpFmtCanonCache = { zone: null, map: new Map() };
const WW_TP_FMT_CANON_CACHE_MAX = 512;
function wwTpFmtCanonicalSecond(epochSeconds) {
    const zone = wwDisplayTimezone();
    if (wwTpFmtCanonCache.zone !== zone) { wwTpFmtCanonCache.zone = zone; wwTpFmtCanonCache.map.clear(); }
    let entry = wwTpFmtCanonCache.map.get(epochSeconds);
    if (!entry) {
        const wall = wwTpFmtWallClock(epochSeconds);
        const [year, month, day] = wall.date.split("-").map(Number);
        const [hour, minute, second] = wall.clock.split(":").map(Number);
        const offset = wwTpFmtDaysFromCivil(year, month, day) * 86400 + hour * 3600 + minute * 60 + second - epochSeconds;   // the wall clock read as if it were UTC, less the instant
        const magnitude = Math.abs(offset);
        const offsetText = (offset >= 0 ? "+" : "-") + wwTpFmtPad(Math.floor(magnitude / 3600), 2) + ":" + wwTpFmtPad(Math.floor(magnitude % 3600 / 60), 2)
            + (magnitude % 60 ? ":" + wwTpFmtPad(magnitude % 60, 2) : "");
        entry = { stamp: wwTpFmtPad(year, 4) + "-" + wwTpFmtPad(month, 2) + "-" + wwTpFmtPad(day, 2) + "T" + wwTpFmtPad(hour, 2) + ":" + wwTpFmtPad(minute, 2) + ":" + wwTpFmtPad(second, 2), offsetText };
        if (wwTpFmtCanonCache.map.size >= WW_TP_FMT_CANON_CACHE_MAX) wwTpFmtCanonCache.map.clear();
        wwTpFmtCanonCache.map.set(epochSeconds, entry);
    }
    return entry;
}

// The day displacement of the first and last copied key of a time-of-day table (floor of the unwrapped clock over 24 h); the prefix is needed unless both are 0.
function wwTpFmtCanonicalDayPrefix(meta, firstKeyNs, lastKeyNs) {
    if (meta.kind !== "time_of_day") return false;
    const day = (key) => Math.floor((meta.origin_time_of_day_ns + key) / WW_TP_FMT_NS_PER_DAY);
    return !(day(firstKeyNs) === 0 && day(lastKeyNs) === 0);
}

// -> a function (elapsed_ns key) -> the canonical text. `dayPrefix`: the table-wide decision of wwTpFmtCanonicalDayPrefix for the keys being copied.
function wwTpFmtCanonicalTimeline(meta, dayPrefix) {
    const digits = Math.max(0, Math.min(9, meta.fraction_digits_exact | 0));
    if (meta.kind === "absolute") {
        return (key) => {
            const parts = wwTpFmtAbsoluteParts(meta, key);
            const second = wwTpFmtCanonicalSecond(parts.epochSeconds);
            return second.stamp + wwTpFmtCanonicalFraction(parts.fractionNs, digits) + second.offsetText;
        };
    }
    if (meta.kind === "time_of_day") {
        return (key) => {
            const total = meta.origin_time_of_day_ns + key;
            const day = Math.floor(total / WW_TP_FMT_NS_PER_DAY);
            const within = total - day * WW_TP_FMT_NS_PER_DAY;
            const seconds = Math.floor(within / WW_TP_FMT_NS_PER_SECOND);
            const clock = wwTpFmtPad(Math.floor(seconds / 3600), 2) + ":" + wwTpFmtPad(Math.floor(seconds / 60) % 60, 2) + ":" + wwTpFmtPad(seconds % 60, 2)
                + wwTpFmtCanonicalFraction(within - seconds * WW_TP_FMT_NS_PER_SECOND, digits);
            return dayPrefix ? "D" + day + " " + clock : clock;
        };
    }
    return (key) => {
        const magnitude = Math.abs(key);
        const seconds = Math.floor(magnitude / WW_TP_FMT_NS_PER_SECOND);
        return (key < 0 ? "-" : "") + seconds + wwTpFmtCanonicalFraction(magnitude - seconds * WW_TP_FMT_NS_PER_SECOND, digits);
    };
}

// The Timestamp column's header text in a copy (S6 `timestamp_header`).
function wwTpFmtCanonicalHeader(meta, dayPrefix) {
    if (meta.kind === "absolute") return "Timestamp (" + wwDisplayTimezone() + ")";
    if (meta.kind === "time_of_day") return dayPrefix ? "Time of day (no calendar date; D0 is the recording's reference day)" : "Time of day (no calendar date)";
    return meta.elapsed_reason === "clock_unverified" ? "Elapsed time (s) - recorder clock unverified" : "Elapsed time (s)";
}

// ---- Time controls (Table Page Redesign, Slice S4) -------------------------------------------------------------------------------------------
// Editable text of a native instant, and the label of the table's own time basis, for the per-table From / To / Go to Time inputs. The text is
// written so that table-time.js parses it back to the SAME integer nanoseconds: the whole date and clock (an absolute instant always carries its
// date here, even where the rows omit it), and as many fractional digits as the value needs -- never fewer than the digits that write every native
// timestamp of the recording exactly -- so nothing is rounded on the way into an input.

// The fewest fractional digits (at least `floorDigits`, at most 9) that write `fractionNs` exactly.
function wwTpFmtExactDigits(fractionNs, floorDigits) {
    for (let digits = Math.max(0, floorDigits | 0); digits < 9; digits += 1) {
        if (fractionNs % Math.pow(10, 9 - digits) === 0) return digits;
    }
    return 9;
}

function wwTpFmtNativeDigits(meta) {
    return Math.max(0, Math.min(9, meta.fraction_digits_exact | 0));
}

// elapsedNs: an integer offset from the recording's own origin (any integer a JavaScript number holds exactly, also outside the recording).
function wwTpFmtInputText(meta, elapsedNs) {
    const floor = wwTpFmtNativeDigits(meta);
    if (meta.kind === "absolute") {
        const parts = wwTpFmtAbsoluteParts(meta, elapsedNs);
        const wall = wwTpFmtWallClock(parts.epochSeconds);
        return wall.date + " " + wall.clock + wwTpFmtFraction(parts.fractionNs, wwTpFmtExactDigits(parts.fractionNs, floor));
    }
    if (meta.kind === "time_of_day") {
        const total = meta.origin_time_of_day_ns + elapsedNs;
        const wrapped = ((total % WW_TP_FMT_NS_PER_DAY) + WW_TP_FMT_NS_PER_DAY) % WW_TP_FMT_NS_PER_DAY;
        const seconds = Math.floor(wrapped / WW_TP_FMT_NS_PER_SECOND);
        const fractionNs = wrapped - seconds * WW_TP_FMT_NS_PER_SECOND;
        const clock = wwTpFmtPad(Math.floor(seconds / 3600), 2) + ":" + wwTpFmtPad(Math.floor(seconds / 60) % 60, 2) + ":" + wwTpFmtPad(seconds % 60, 2);
        return clock + wwTpFmtFraction(fractionNs, wwTpFmtExactDigits(fractionNs, floor));
    }
    const magnitude = Math.abs(elapsedNs);
    const seconds = Math.floor(magnitude / WW_TP_FMT_NS_PER_SECOND);
    const fractionNs = magnitude - seconds * WW_TP_FMT_NS_PER_SECOND;
    return (elapsedNs < 0 ? "-" : "") + seconds + wwTpFmtFraction(fractionNs, wwTpFmtExactDigits(fractionNs, floor));
}

// The CANONICAL time of a row, as the wire shape the time endpoints accept (an exact instant or time of day, in whole parts: never a floating-point epoch).
// Used by the synchronised table to keep a scroll anchor that survives a change of the union (S5b, D6): the topmost visible row's own timestamp.
// elapsed -> null: an elapsed-only table is never synchronised and has no canonical clock.
function wwTpFmtSpecOfElapsed(meta, elapsedNs) {
    if (meta.kind === "absolute") {
        const parts = wwTpFmtAbsoluteParts(meta, elapsedNs);
        return { kind: "absolute", epoch_s: parts.epochSeconds, frac_ns: parts.fractionNs };
    }
    if (meta.kind === "time_of_day") {
        const total = meta.origin_time_of_day_ns + elapsedNs;
        return { kind: "time_of_day", time_of_day_ns: ((total % WW_TP_FMT_NS_PER_DAY) + WW_TP_FMT_NS_PER_DAY) % WW_TP_FMT_NS_PER_DAY };
    }
    return null;
}

// The table's own time basis, as the controls name it. `zone` is the display timezone for an absolute basis (DEC-122), otherwise null.
function wwTpFmtBasis(meta) {
    if (meta.kind === "absolute") {
        const zone = wwDisplayTimezone();
        return {
            kind: "absolute", zone, label: zone, placeholder: "YYYY-MM-DD HH:mm:ss.ffffff",
            title: "Calendar date and time of day in " + zone + " (the display timezone). Fractional seconds to the nanosecond are accepted.",
        };
    }
    if (meta.kind === "time_of_day") {
        return {
            kind: "time_of_day", zone: null, label: "Time of day", placeholder: "HH:mm:ss.ffffff",
            title: "Clock time of day. This recording carries no calendar date, so none is entered or shown; a time that falls after midnight is entered as the clock reads.",
        };
    }
    const unverified = meta.elapsed_reason === "clock_unverified";
    return {
        kind: "elapsed", zone: null, label: unverified ? "Elapsed (s) · clock unverified" : "Elapsed (s)", placeholder: "seconds, e.g. 0.125",
        title: unverified
            ? "Seconds since the recording's own start. The recorder clock's time basis is unverified, so no absolute time is used."
            : "Seconds since the recording's own start; the recording carries no clock reference.",
    };
}

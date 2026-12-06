"""Seeded randomised scenario generator for the oracle's property tests (no `app` import).

Everything is derived from `random.Random(seed)`, so a failing seed reproduces exactly: the test id carries the seed and `describe(seed)`
prints the scenario. The generator builds canonical keys with the independent composition (`canonical.absolute_key`) from regular grids
(rates the project actually meets: 1,200 / 4,096 / 4,800 / 9,600 Hz are non-integer-interval), with engineered coincidences, near-misses of
1 ns / 100 ns / 1 us, and optional injected defects whose EXPECTED consequence is recorded here, never read back from the oracle.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field

from . import canonical, oracle_b
from .oracle_b import Member

RATES_HZ = (1000.0, 2000.0, 5000.0, 1200.0, 2400.0, 4096.0, 4800.0, 9600.0)
OFFSETS_NS = (0, 0, 1, 100, 900, 1000, 200_000, 400_000)


@dataclass
class Scenario:
    seed: int
    members: list[Member]
    values: dict[str, list[float]]
    injected: list[tuple[str, str, bool]] = field(default_factory=list)      # (kind, member_id, member_active)
    anchor_policy: str = oracle_b.ANCHOR_ALL_MEMBERS

    def expected_refusal_codes(self) -> set[str]:
        """What SHOULD be refused, from the injection record alone."""
        codes: set[str] = set()
        for kind, _member_id, active in self.injected:
            if kind == "duplicate" and active:
                codes.add(oracle_b.REFUSAL_DUPLICATE_KEYS)
            elif kind == "disorder" and active:
                codes.add(oracle_b.REFUSAL_NON_MONOTONIC)
            elif kind == "anchor" and (active or self.anchor_policy == oracle_b.ANCHOR_ALL_MEMBERS):
                codes.add(oracle_b.REFUSAL_ANCHOR)
            elif kind == "unsupported" and active:
                codes.add(oracle_b.REFUSAL_UNSUPPORTED_AXIS)
        return codes

    def expected_status(self) -> str:
        if len(self.participants()) < 2:
            return oracle_b.STATUS_SINGLE_PARTICIPANT
        return oracle_b.STATUS_REFUSED if self.expected_refusal_codes() else oracle_b.STATUS_SYNCHRONISED

    def participants(self) -> list[Member]:
        return [m for m in self.members if m.active]


def _grid_keys(rng: random.Random, rate_hz: float, n: int, origin_epoch_s: int, origin_frac_ns: int, shift_ns: int) -> tuple[int, ...]:
    return tuple(canonical.absolute_key(origin_epoch_s, origin_frac_ns, k / rate_hz) + shift_ns for k in range(n))


def build(seed: int, *, max_members: int = 5, max_rows: int = 60, inject: str | None = "random") -> Scenario:
    rng = random.Random(seed)
    count = rng.randint(2, max_members)
    base_epoch = rng.choice((1_700_000_000, 1_772_791_500, 4_102_444_800, 2_000_000_000, -86_400))       # incl. a future date and a pre-1970 one
    base_frac_ns = rng.randrange(0, 1000) * 1000
    members: list[Member] = []
    values: dict[str, list[float]] = {}
    for i in range(count):
        rate = rng.choice(RATES_HZ)
        n = rng.randint(1, max_rows)
        # members start on a shared grid slot most of the time (so coincidences exist), otherwise at a near-miss offset
        slot_us = rng.choice((0, 200, 400, 1000, 2000)) * (1 if rng.random() < 0.7 else 0)
        shift = slot_us * 1000 + rng.choice(OFFSETS_NS) * (1 if rng.random() < 0.3 else 0)
        keys = list(_grid_keys(rng, rate, n, base_epoch, base_frac_ns, shift))
        # make the keys strictly increasing even for the odd rounding collision (a 9600 Hz grid cannot collide, but a shift could not either)
        member_id = f"m{i}"
        active = rng.random() > 0.2
        members.append(Member(member_id, tuple(keys), active=active, columns=tuple(f"{member_id}c{j}" for j in range(rng.randint(1, 3)))))
        values[member_id] = [float(rng.randint(-1000, 1000)) for _ in range(n)]
    scenario = Scenario(seed, members, values)
    if not any(m.active for m in members):
        members[0] = _with(members[0], active=True)

    mode = inject
    if mode == "random":
        mode = rng.choice((None, None, None, "duplicate", "disorder", "anchor", "unsupported"))
    if mode:
        target_index = rng.randrange(len(members))
        target = members[target_index]
        keys = list(target.keys)
        if mode == "duplicate" and len(keys) >= 2:
            j = rng.randrange(len(keys) - 1)
            keys[j + 1] = keys[j]
            members[target_index] = _with(target, keys=tuple(keys))
        elif mode == "disorder" and len(keys) >= 2:
            j = rng.randrange(len(keys) - 1)
            keys[j], keys[j + 1] = keys[j + 1], keys[j]
            members[target_index] = _with(target, keys=tuple(keys))
        elif mode == "anchor":
            members[target_index] = _with(target, anchor_ok=False, anchor_reason="importer fallback timestamp")
        elif mode == "unsupported":
            members[target_index] = _with(target, axis_supported=False)
        else:
            mode = None
        if mode:
            scenario.injected.append((mode, target.member_id, members[target_index].active))
    scenario.members = members
    return scenario


def _with(member: Member, **changes) -> Member:
    data = {f: getattr(member, f) for f in ("member_id", "keys", "active", "columns", "kind", "anchor_ok", "anchor_reason", "axis_supported")}
    data.update(changes)
    return Member(**data)


def describe(seed: int, **kwargs) -> str:
    s = build(seed, **kwargs)
    lines = [f"seed={seed} injected={s.injected}"]
    for m in s.members:
        lines.append(f"  {m.member_id}: active={m.active} rows={len(m.keys)} first={m.keys[0]} last={m.keys[-1]} anchor_ok={m.anchor_ok} supported={m.axis_supported}")
    return "\n".join(lines)

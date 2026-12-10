# S5c-6C OP-B1 resource-admission characterisation (sanitised summary)

Characterisation only: no estimate, default or algorithm was changed. In-process backend (environment E1), synthetic fixtures (DEC-222). Defaults: cache 64 MiB, workspace quota 50 % (32 MiB), maximum entry 32 MiB, working-memory budget 128 MiB, 64 bytes per participating native row. `Equation retained` = 8 N + 20 (N - largest recording) + 4,096 bytes; `equation working` = 64 N. The larger limits were used only in isolated test processes and only to measure workloads the defaults refuse: *entry relaxed* = maximum entry 64 MiB (cache 256 MiB), working budget unchanged; *working relaxed* = working budget 1 GiB, entry limit unchanged; *both relaxed* = cache 1 GiB, quota 100 %, entry 512 MiB, working 1 GiB. Measured retained = the index bytes the application reported; measured transient = the peak of the process private memory above its starting point while the index was built.

| Family | Fixture | Participating native rows (N) | Equation retained MiB | Equation working MiB | Defaults | Entry relaxed only | Working relaxed only | Both relaxed | Measured retained MiB | Measured transient MiB |
|---|---|---|---|---|---|---|---|---|---|---|
| pinned | F3 | 915,904 | 12.89 | 55.9 | admitted | - | - | - | 7.4 | 13.5 |
| pinned | F4 | 2,518,736 | 35.43 | 153.73 | refused | refused | refused | admitted | 20.3 | 40.3 |
| pinned | F5 | 5,037,472 | 70.86 | 307.46 | refused | refused | refused | admitted | 40.6 | 83.3 |
| distribution | 2x800k-coincident | 1,600,000 | 27.47 | 97.66 | admitted | - | - | - | 27.5 | 64.1 |
| distribution | 2x800k-partial | 1,600,000 | 27.47 | 97.66 | admitted | - | - | - | 19.8 | 45.6 |
| distribution | 2x800k-noncoincident | 1,600,000 | 27.47 | 97.66 | admitted | - | - | - | 12.2 | 26.0 |
| distribution | 2x800k-irregular | 1,600,000 | 27.47 | 97.66 | admitted | - | - | - | 12.2 | 26.0 |
| participants | 2x800000-partial | 1,600,000 | 27.47 | 97.66 | admitted | - | - | - | 19.8 | 44.4 |
| participants | 4x400000-partial | 1,600,000 | 35.1 | 97.66 | refused | admitted | refused | admitted | 23.7 | 53.6 |
| participants | 8x200000-partial | 1,600,000 | 38.91 | 97.66 | refused | admitted | refused | admitted | 25.6 | 58.2 |
| participants | 16x100000-partial | 1,600,000 | 40.82 | 97.66 | refused | admitted | refused | admitted | 26.5 | 60.4 |
| participants | 32x50000-partial | 1,600,000 | 41.77 | 97.66 | refused | admitted | refused | admitted | 27.0 | 59.7 |
| participants | 64x25000-partial | 1,600,000 | 42.25 | 97.66 | refused | admitted | refused | admitted | 27.2 | 63.9 |
| boundary | 2x850000-noncoincident | 1,700,000 | 29.19 | 103.76 | admitted | - | - | - | 13.0 | 26.1 |
| boundary | 2x950000-noncoincident | 1,900,000 | 32.62 | 115.97 | refused | admitted | refused | admitted | 14.5 | 29.1 |
| boundary | 2x1000000-noncoincident | 2,000,000 | 34.34 | 122.07 | refused | admitted | refused | admitted | 15.3 | 32.6 |
| boundary | 2x1050000-noncoincident | 2,100,000 | 36.05 | 128.17 | refused | refused | refused | admitted | 16.0 | 32.2 |
| boundary | 2x1100000-noncoincident | 2,200,000 | 37.77 | 134.28 | refused | refused | refused | admitted | 16.8 | 35.8 |

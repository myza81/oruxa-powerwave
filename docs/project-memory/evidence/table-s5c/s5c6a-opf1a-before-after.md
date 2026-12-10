# S5c-6A OP-F1A before / after (sanitised summary)

Synthetic fixtures (DEC-222). `baseline` = the frontend of `041aa83` (every logical column in the DOM); `candidate` = the final S5c-6 frontend. Same host, backend, viewport (1,600 x 900), fixtures, scroll sequences and instrumentation, run one after the other (alternating which tree goes first). Headless Chromium, on battery power, 60 Hz display; n = 5 repetitions for the latency rows (a p95 of five is the maximum: exploratory). Raw observations are kept outside the repository.

### Rendered structure at the first usable table (same viewport, 1,600 x 900)

| Fixture | Logical columns | Tree | Rendered rows | Channel headers drawn | Header cells | DOM cells (rows x cells) | DOM nodes |
|---|---|---|---|---|---|---|---|
| W1a | 6 | baseline | 39 | 6 | 7 | 273 | 3998 |
| W1a | 6 | candidate | 39 | 6 | 7 | 273 | 3998 |
| F1 | 28 | baseline | 39 | 28 | 29 | 1131 | 6597 |
| F1 | 28 | candidate | 39 | 14 | 16 | 624 | 6035 |
| W2 | 80 | baseline | 39 | 80 | 81 | 3159 | 11252 |
| W2 | 80 | candidate | 39 | 14 | 16 | 624 | 8454 |
| W3 | 168 | baseline | 39 | 168 | 169 | 6591 | 21103 |
| W3 | 168 | candidate | 39 | 14 | 16 | 624 | 14521 |
| W4c | 288 | baseline | 39 | 288 | 289 | 11271 | 29882 |
| W4c | 288 | candidate | 39 | 14 | 16 | 624 | 15533 |

### Scrolling pacing (headless Chromium, 120 wheel events, one frame callback per display refresh; milliseconds between frames; the _notch rows are ordinary 120 px mouse-wheel notches every 33 ms, the others are stress patterns of 300 to 900 px every 16 ms)

| Fixture | Columns | Direction | Tree | frame p50 | frame p95 | over 33 ms | long tasks | script s | layout s | task s | window requests | DOM cells after |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| W1a | 6 | vertical | baseline | 16.7 | 16.8 | 1 | 1 | 0.38 | 0.75 | 2.80 | 6 | 329 |
| W1a | 6 | vertical | candidate | 16.7 | 16.8 | 0 | 0 | 0.34 | 0.71 | 2.70 | 6 | 329 |
| W1a | 6 | horizontal | baseline | 16.7 | 16.7 | 0 | 0 | 0.02 | 0 | 0.16 | 0 | 273 |
| W1a | 6 | horizontal | candidate | 16.7 | 16.7 | 0 | 0 | 0.02 | 0 | 0.17 | 0 | 273 |
| W1a | 6 | diagonal | baseline | 16.7 | 16.7 | 0 | 0 | 0.23 | 0.48 | 2.09 | 0 | 329 |
| W1a | 6 | diagonal | candidate | 16.7 | 16.7 | 0 | 0 | 0.23 | 0.47 | 2.13 | 0 | 329 |
| W1a | 6 | vertical_notch | baseline | 16.7 | 16.7 | 0 | 0 | 0.15 | 0.25 | 1.62 | 0 | 273 |
| W1a | 6 | vertical_notch | candidate | 16.7 | 16.8 | 0 | 0 | 0.14 | 0.27 | 1.67 | 0 | 273 |
| W1a | 6 | horizontal_notch | baseline | 16.7 | 16.8 | 0 | 0 | 0.02 | 0 | 0.23 | 0 | 273 |
| W1a | 6 | horizontal_notch | candidate | 16.7 | 16.7 | 0 | 0 | 0.02 | 0 | 0.19 | 0 | 273 |
| F1 | 28 | vertical | baseline | 16.7 | 50 | 30 | 18 | 0.68 | 1.28 | 5.25 | 6 | 1363 |
| F1 | 28 | vertical | candidate | 16.7 | 33.4 | 9 | 1 | 0.53 | 0.92 | 3.98 | 6 | 752 |
| F1 | 28 | horizontal | baseline | 16.7 | 16.8 | 0 | 0 | 0.03 | 0 | 0.37 | 0 | 1131 |
| F1 | 28 | horizontal | candidate | 16.7 | 16.8 | 2 | 0 | 0.10 | 0.14 | 0.85 | 0 | 663 |
| F1 | 28 | diagonal | baseline | 16.7 | 33.3 | 14 | 0 | 0.44 | 0.86 | 3.87 | 0 | 1363 |
| F1 | 28 | diagonal | candidate | 16.7 | 33.3 | 9 | 0 | 0.46 | 0.72 | 3.46 | 0 | 1034 |
| F1 | 28 | vertical_notch | baseline | 16.7 | 16.7 | 0 | 0 | 0.22 | 0.42 | 2.70 | 0 | 1131 |
| F1 | 28 | vertical_notch | candidate | 16.7 | 16.7 | 0 | 0 | 0.23 | 0.42 | 2.66 | 0 | 858 |
| F1 | 28 | horizontal_notch | baseline | 16.7 | 16.7 | 0 | 0 | 0.07 | 0 | 0.93 | 0 | 1131 |
| F1 | 28 | horizontal_notch | candidate | 16.7 | 16.8 | 0 | 0 | 0.12 | 0.07 | 1.10 | 0 | 858 |
| W2 | 80 | vertical | baseline | 16.7 | 100.0 | 116 | 107 | 1.65 | 3.00 | 11.54 | 12 | 3807 |
| W2 | 80 | vertical | candidate | 16.7 | 33.4 | 19 | 8 | 0.62 | 1.26 | 5.22 | 12 | 752 |
| W2 | 80 | horizontal | baseline | 16.7 | 16.8 | 0 | 0 | 0.07 | 0 | 1.75 | 0 | 3159 |
| W2 | 80 | horizontal | candidate | 16.7 | 33.4 | 14 | 3 | 0.45 | 0.61 | 3.17 | 0 | 663 |
| W2 | 80 | diagonal | baseline | 16.7 | 83.3 | 83 | 63 | 1.02 | 2.08 | 8.20 | 0 | 3807 |
| W2 | 80 | diagonal | candidate | 16.7 | 49.9 | 36 | 13 | 0.70 | 1.10 | 4.87 | 0 | 1034 |
| W2 | 80 | vertical_notch | baseline | 16.7 | 33.4 | 34 | 1 | 0.40 | 0.97 | 4.91 | 0 | 3159 |
| W2 | 80 | vertical_notch | candidate | 16.7 | 16.7 | 0 | 0 | 0.22 | 0.42 | 2.95 | 0 | 858 |
| W2 | 80 | horizontal_notch | baseline | 16.7 | 16.8 | 0 | 0 | 0.08 | 0 | 1.16 | 0 | 3159 |
| W2 | 80 | horizontal_notch | candidate | 16.7 | 16.8 | 2 | 2 | 0.13 | 0.09 | 1.17 | 0 | 858 |
| W3 | 168 | vertical | baseline | 16.7 | 233.4 | 134 | 132 | 4.25 | 6.79 | 28.36 | 27 | 7943 |
| W3 | 168 | vertical | candidate | 16.7 | 50 | 62 | 41 | 0.79 | 1.35 | 7.16 | 27 | 752 |
| W3 | 168 | horizontal | baseline | 16.7 | 16.7 | 0 | 0 | 0.10 | 0 | 3.00 | 0 | 6591 |
| W3 | 168 | horizontal | candidate | 16.7 | 36.7 | 27 | 11 | 0.49 | 0.66 | 3.89 | 0 | 624 |
| W3 | 168 | diagonal | baseline | 16.7 | 200 | 121 | 120 | 2.70 | 4.68 | 21.09 | 0 | 7943 |
| W3 | 168 | diagonal | candidate | 16.7 | 50 | 60 | 44 | 0.75 | 1.15 | 5.93 | 0 | 893 |
| W3 | 168 | vertical_notch | baseline | 16.7 | 100.1 | 120 | 120 | 0.95 | 1.91 | 13.60 | 0 | 6591 |
| W3 | 168 | vertical_notch | candidate | 16.7 | 33.4 | 19 | 1 | 0.26 | 0.46 | 4.27 | 0 | 780 |
| W3 | 168 | horizontal_notch | baseline | 16.7 | 16.7 | 0 | 0 | 0.11 | 0 | 1.74 | 0 | 6591 |
| W3 | 168 | horizontal_notch | candidate | 16.7 | 16.8 | 7 | 5 | 0.16 | 0.10 | 1.56 | 0 | 780 |
| W4c | 288 | vertical | baseline | 16.7 | 383.3 | 133 | 131 | 5.66 | 9.93 | 38.79 | 30 | 13583 |
| W4c | 288 | vertical | candidate | 16.7 | 50.1 | 75 | 65 | 0.82 | 1.68 | 7.46 | 30 | 752 |
| W4c | 288 | horizontal | baseline | 16.7 | 33.4 | 13 | 0 | 0.13 | 0 | 4.14 | 0 | 11271 |
| W4c | 288 | horizontal | candidate | 16.7 | 50 | 36 | 26 | 0.54 | 0.79 | 4.26 | 0 | 624 |
| W4c | 288 | diagonal | baseline | 16.7 | 250 | 122 | 120 | 3.34 | 6.04 | 24.69 | 0 | 13583 |
| W4c | 288 | diagonal | candidate | 16.7 | 50.1 | 64 | 50 | 0.75 | 1.36 | 6.14 | 0 | 893 |
| W4c | 288 | vertical_notch | baseline | 16.7 | 100 | 121 | 120 | 1.16 | 2.69 | 13.03 | 0 | 11271 |
| W4c | 288 | vertical_notch | candidate | 16.7 | 16.8 | 3 | 0 | 0.27 | 0.52 | 3.81 | 0 | 780 |
| W4c | 288 | horizontal_notch | baseline | 16.7 | 16.8 | 1 | 0 | 0.14 | 0 | 2.09 | 0 | 11271 |
| W4c | 288 | horizontal_notch | candidate | 16.7 | 16.8 | 8 | 8 | 0.18 | 0.18 | 1.86 | 0 | 780 |

### Go to Time, Apply and Reset (milliseconds from the click to the settled table)

| Fixture | Tree | Go to Time median | p95 | Apply median | p95 | Reset median | p95 |
|---|---|---|---|---|---|---|---|
| W1a | baseline | 61.1 | 81.6 | 62.9 | 65.7 | 39.3 | 40.5 |
| W1a | candidate | 69.7 | 101.3 | 74.2 | 87.7 | 41.1 | 43.0 |
| F1 | baseline | 97.2 | 115.2 | 67 | 94.6 | 60.2 | 64.0 |
| F1 | candidate | 94.9 | 96.1 | 81 | 90.0 | 51.2 | 57.0 |
| W2 | baseline | 168.9 | 200.3 | 177.4 | 195.9 | 118.4 | 122.9 |
| W2 | candidate | 97.7 | 99.3 | 78.3 | 84.7 | 56.1 | 59.2 |
| W3 | baseline | 288.6 | 319.3 | 266.9 | 306.9 | 206.3 | 240.9 |
| W3 | candidate | 116.1 | 133.1 | 85.7 | 92.7 | 60.9 | 63.3 |
| W4c | baseline | 446.3 | 468.7 | 415.9 | 459.2 | 316.6 | 335.5 |
| W4c | candidate | 109 | 114.8 | 64.9 | 91.5 | 61.5 | 67.6 |

### Final row and final column

| Fixture | Tree | Logical columns | Total rows | Final row rendered | Final column inside viewport | Last cell of the last row |
|---|---|---|---|---|---|---|
| W1a | baseline | 6 | 50001 | True | True | -25.1 |
| W1a | candidate | 6 | 50001 | True | True | -25.1 |
| F1 | baseline | 28 | 223883 | True | True |  |
| F1 | candidate | 28 | 223883 | True | True |  |
| W2 | baseline | 80 | 360001 | True | True | -460.14 |
| W2 | candidate | 80 | 360001 | True | True | -460.14 |
| W3 | baseline | 168 | 500001 | True | True | -599.36 |
| W3 | candidate | 168 | 500001 | True | True | -599.36 |
| W4c | baseline | 288 | 130001 | True | True | 796.05 |
| W4c | candidate | 288 | 130001 | True | True | 796.05 |

### First usable table, acknowledgement and navigation (scale specification; milliseconds, p95 unless stated)

| Fixture | Tree | first usable cold | first usable warm | Synchronise ack | Show all ack | uncached navigation | cached navigation | channel-only change | max window response bytes | heap before to after (MiB) | DOM cells |
|---|---|---|---|---|---|---|---|---|---|---|---|
| W1a | baseline | 157 | 160 | 32 | 50 | 177 | 39 | 62 | 29006 | 5.3 to 6.1 | 493 |
| W1a | candidate | 157 | 166 | 31 | 51 | 189 | 37 | 48 | 29006 | 5.3 to 6.2 | 493 |
| F1 | baseline | 254 | 405 | 73 | 45 | 347 | 72 | 93 | 273468 | 5.9 to 14.5 | 2093 |
| F1 | candidate | 241 | 389 | 72 | 51 | 277 | 57 | 79 | 273468 | 5.9 to 14.3 | 1482 |
| W2 | baseline | 724 | 506 | 159 | 71 | 893 | 158 | 196 | 677618 | 6.7 to 26.8 | 5644 |
| W2 | candidate | 602 | 403 | 150 | 66 | 538 | 56 | 76 | 677618 | 6.9 to 25.4 | 2589 |
| W3 | baseline | 1081 | 848 | 274 | 125 | 1450 | 247 | 360 | 678311 | 8.6 to 51.7 | 11967 |
| W3 | candidate | 933 | 754 | 274 | 137 | 796 | 68 | 92 | 678311 | 8.6 to 46.4 | 4776 |
| W4c | baseline | 1391 | 1146 | 396 | 157 | 2481 | 522 | 506 | 677665 | 10.3 to 58.8 | 19858 |
| W4c | candidate | 1030 | 844 | 278 | 131 | 682 | 65 | 92 | 677665 | 10.1 to 51.6 | 4768 |

### Cell equivalence at 16 fixed scroll positions (rendered cells of the candidate against the baseline's cells of the same row and column)

| Fixture | Positions | Cells compared | Mismatches | Visible columns not drawn by the candidate | Columns drawn (candidate, max) | Columns drawn (baseline) |
|---|---|---|---|---|---|---|
| W1a | 16 | 4104 | 0 | 0 | 6 | 6 |
| F1 | 16 | 11628 | 0 | 0 | 20 | 28 |
| W2 | 16 | 11628 | 0 | 0 | 20 | 80 |
| W3 | 16 | 11970 | 0 | 0 | 21 | 168 |
| W4c | 16 | 11628 | 0 | 0 | 20 | 288 |

# S5c-6A column overscan trade-off (sanitised summary)

Overscan = channel columns drawn beyond each edge of the viewport when the rendered run is placed (the shipped value is **6**; 3, 12 and 20 are test variants of the same code). Cell = `frame p95 ms / frames over 33 ms / long tasks / DOM cells after`. One run each, headless Chromium, same session; run-to-run variation is of the order of one frame step, so only large differences are meaningful.

| Fixture | Pattern | baseline (all columns) | overscan 3 | overscan 6 (shipped) | overscan 12 | overscan 20 |
|---|---|---|---|---|---|---|
| W2 | vertical | 100 / 116 / 106 / 3807 | 33 / 15 / 4 / 611 | 33 / 26 / 7 / 752 | 50 / 46 / 37 / 1034 | 50 / 67 / 66 / 1410 |
| W2 | horizontal | 17 / 0 / 0 / 3159 | 33 / 11 / 0 / 546 | 33 / 11 / 5 / 663 | 50 / 28 / 25 / 897 | 50 / 18 / 18 / 1209 |
| W2 | diagonal | 67 / 79 / 61 / 3807 | 33 / 27 / 7 / 752 | 50 / 46 / 27 / 1034 | 50 / 38 / 26 / 1457 | 50 / 57 / 49 / 1551 |
| W2 | vertical_notch | 33 / 27 / 1 / 3159 | 17 / 0 / 0 / 546 | 17 / 0 / 0 / 858 | 17 / 3 / 0 / 1209 | 17 / 6 / 1 / 1287 |
| W2 | horizontal_notch | 17 / 0 / 0 / 3159 | 17 / 1 / 0 / 546 | 17 / 4 / 2 / 858 | 17 / 0 / 0 / 1209 | 17 / 0 / 0 / 1287 |
| W3 | vertical | 236 / 132 / 130 / 7943 | 50 / 45 / 17 / 611 | 50 / 65 / 48 / 752 | 67 / 85 / 78 / 1034 | 83 / 107 / 99 / 1410 |
| W3 | horizontal | 17 / 2 / 0 / 6591 | 33 / 14 / 1 / 663 | 50 / 34 / 24 / 624 | 58 / 34 / 35 / 1014 | 67 / 18 / 18 / 1599 |
| W3 | diagonal | 200 / 122 / 120 / 7943 | 50 / 53 / 12 / 752 | 50 / 57 / 40 / 893 | 67 / 84 / 77 / 1551 | 75 / 102 / 88 / 1927 |
| W3 | vertical_notch | 100 / 120 / 120 / 6591 | 17 / 5 / 0 / 546 | 33 / 17 / 0 / 780 | 33 / 25 / 3 / 1287 | 50 / 42 / 16 / 1599 |
| W3 | horizontal_notch | 17 / 0 / 0 / 6591 | 17 / 7 / 0 / 546 | 17 / 6 / 4 / 780 | 17 / 1 / 0 / 1287 | 17 / 0 / 0 / 1599 |
| W4c | vertical | 387 / 137 / 134 / 13583 | 50 / 46 / 35 / 611 | 67 / 84 / 78 / 752 | 83 / 94 / 86 / 1034 | 83 / 106 / 91 / 1410 |
| W4c | horizontal | 33 / 10 / 0 / 11271 | 50 / 45 / 24 / 663 | 50 / 45 / 32 / 624 | 67 / 36 / 36 / 1014 | 67 / 18 / 18 / 1599 |
| W4c | diagonal | 267 / 121 / 120 / 13583 | 50 / 60 / 40 / 752 | 50 / 61 / 51 / 893 | 67 / 80 / 67 / 1551 | 67 / 81 / 64 / 1927 |
| W4c | vertical_notch | 100 / 121 / 120 / 11271 | 17 / 0 / 0 / 546 | 17 / 8 / 0 / 780 | 33 / 20 / 0 / 1287 | 33 / 33 / 4 / 1599 |
| W4c | horizontal_notch | 17 / 1 / 0 / 11271 | 33 / 19 / 19 / 546 | 17 / 8 / 7 / 780 | 17 / 0 / 0 / 1287 | 17 / 0 / 0 / 1599 |

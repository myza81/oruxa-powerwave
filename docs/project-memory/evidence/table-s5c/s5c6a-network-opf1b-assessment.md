# S5c-6A network profiles for the OP-F1B assessment (sanitised summary)

Candidate frontend, Chromium, DevTools network emulation (latency and throughput), n = 5 per cell, median (maximum) in milliseconds. Synthetic fixtures. Unchanged by OP-F1A: the window responses still carry every logical column (about 678 KB for W2 to W4c).

| Fixture | Profile | Latency, down / up | first usable table | uncached navigation |
|---|---|---|---|---|
| W2 | N0 | unrestricted | 478 (697) | 391 (554) |
| W2 | N1 | 20 ms, 100 / 20 Mbps | 510 (556) | 566 (734) |
| W2 | N2 | 80 ms, 20 / 5 Mbps | 787 (788) | 890 (1218) |
| W2 | N3 | 150 ms, 5 / 1 Mbps | 1883 (1917) | 2750 (2905) |
| W3 | N0 | unrestricted | 801 (1030) | 651 (819) |
| W3 | N1 | 20 ms, 100 / 20 Mbps | 884 (961) | 773 (1034) |
| W3 | N2 | 80 ms, 20 / 5 Mbps | 1396 (1666) | 1165 (1951) |
| W3 | N3 | 150 ms, 5 / 1 Mbps | 3624 (3710) | 4384 (4788) |

# Initial Benchmark Status

Run date: 2026-12-08

The benchmark apps are committed as a clean Vesk-versus-vanilla baseline. Vesk is currently ahead of its earlier dynamic benchmarks but still needs the direct static fast path verified and benchmarked against vanilla.

Pending measurements:

- warm TTFB for `/` and `/about`;
- p95/p99 TTFB;
- response bytes;
- first-load JS bytes;
- production output bytes;
- memory and CPU;
- cold startup;
- Chromium TTI/hydration.

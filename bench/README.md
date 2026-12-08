# Vesk vs Vanilla Benchmark

This directory contains two minimal apps with the same `/` and `/about` routes:

- `vesk/` — compiler-first Vesk benchmark app
- `vanilla/` — direct `node:http` and HTML/JavaScript baseline

Target: make Vesk static route TTFB, output size, hydration cost, and route chunk size approach the vanilla baseline while outperforming heavier framework runtimes.

## Run

```bash
cd bench/vesk
npm install
npm run build
npm run start -- --port 3000
```

```bash
cd bench/vanilla
npm start
```

## Benchmark

Send warm requests and compare:

```bash
for i in $(seq 1 30); do curl -sS -o /dev/null -w '%{time_starttransfer}\n' http://127.0.0.1:3000/; done
for i in $(seq 1 30); do curl -sS -o /dev/null -w '%{time_starttransfer}\n' http://127.0.0.1:3002/; done
```

Record median/p95/p99 TTFB, response bytes, first-load JS, total production output bytes, memory, CPU, and cold-start time.

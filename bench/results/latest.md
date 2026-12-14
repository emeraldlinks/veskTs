# Vesk production benchmark

- Date: 2026-12-09T10:45:26.882Z
- Host: linux/arm64, 8× Cortex-A55, 8 GB, Node v26.8.2

## Latency (fetch, default encoding)

| Route | Vesk p50 | Vesk p95 | Vanilla p50 | Vanilla p95 |
| --- | --- | --- | --- | --- |
| / | 17.486 ms | 39.975 ms | 5.498 ms | 14.713 ms |
| /about | 16.133 ms | 181.021 ms | 5.089 ms | 8.306 ms |
| /posts | 14.786 ms | 186.405 ms | 4.693 ms | 6.864 ms |
| /statements | 15.582 ms | 169.199 ms | 5.666 ms | 7.177 ms |

## Throughput

| Concurrency | Vesk RPS | Vesk p95 | Vanilla RPS | Vanilla p95 |
| --- | --- | --- | --- | --- |
| c50 | 36.6 | 1013.336 ms | 227.2 | 341.562 ms |
| c100 | 61.6 | 2402.695 ms | 155.6 | 1045.338 ms |

## HTTP semantics

- `POST`-less API `HEAD`: status 200, body 0 bytes
- prerendered `HEAD`: status 200, body 0 bytes
- conditional `If-None-Match`: status 304, body 0 bytes
- gzip negotiation: gzip, 1262 wire bytes (identity 4077)

## Memory

- Vesk RSS: 145.5 MB idle → 174.3 MB after load
- Vanilla RSS: 54.6 MB idle → 69.7 MB after load
- Cold start: avg 4989.472 ms (4782.523, 5205.085, 4980.807 ms)

## Client assets

- client bundle: 143698 B
- client total: 258741 B across 6 chunks
- largest chunk: page-posts.1750f41cc2.js (36806 B)

## Browser (mobile viewport)

| Target | CLS | TTFB | FCP | Load | JS transfer |
| --- | --- | --- | --- | --- | --- |
| vesk /posts | 0 | 51.3 ms | 880 ms | 1091.1 ms |
| vesk / | 0 | 57.5 ms | 1392 ms | 1495.5 ms |
| vanilla /posts | 0 | 42.8 ms | 932 ms | 473.2 ms |
| vanilla / | 0 | 38.4 ms | 1012 ms | 546.7 ms |

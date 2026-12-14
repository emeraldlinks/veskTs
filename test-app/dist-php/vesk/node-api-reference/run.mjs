import { pathToFileURL } from 'node:url';
import { Buffer } from 'node:buffer';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const job = JSON.parse(input || '{}');
const mod = await import(pathToFileURL(String(job.handler)).href);
const method = String(job.method || "GET").toUpperCase();
const init = { method, headers: job.headers || {} };
if (method !== "GET" && method !== "HEAD") init.body = Buffer.from(String(job.body || ""), "base64");
const request = new Request(String(job.url || "http://localhost/"), init);
const fn = mod[method] || mod.default || mod.GET;
try {
  if (typeof fn !== "function") {
    process.stdout.write(JSON.stringify({ status: 405, headers: { allow: Object.keys(mod).join(", ") }, body: "" }));
  } else {
    const result = await fn(request);
    const response = result instanceof Response ? result : new Response(JSON.stringify(result), { headers: { "content-type": "application/json" } });
    const buffer = Buffer.from(await response.arrayBuffer());
    const headers = {};
    response.headers.forEach((value, key) => { headers[key] = value; });
    process.stdout.write(JSON.stringify({ status: response.status, headers, body: buffer.toString("base64") }));
  }
} catch (error) {
  process.stdout.write(JSON.stringify({ status: 500, headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify({ error: "Internal Server Error" })).toString("base64") }));
}

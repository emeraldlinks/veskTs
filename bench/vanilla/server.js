import http from 'node:http'

function html(body) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Vanilla benchmark</title><style>body{margin:0;font-family:Arial,sans-serif;background:#f8fafc;color:#111827}nav{display:flex;gap:24px;padding:16px 32px;border-bottom:1px solid #e5e7eb;background:white}nav a{color:#6b7280;text-decoration:none;font-weight:600}nav a:hover{color:#111827}main{max-width:768px;margin:32px auto;padding:0 16px}footer{text-align:center;color:#9ca3af;padding:32px}</style></head><body><nav><a href="/">Home</a><a href="/about">About</a></nav><main>${body}</main><footer>Powered by Vanilla JavaScript</footer></body></html>`
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url || '/', 'http://localhost').pathname
  if (pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(html('<h1>Welcome to Vanilla JavaScript</h1><p>count: <span id="count">0</span></p><button id="inc">+</button><script>let n=0;document.getElementById("inc").onclick=()=>document.getElementById("count").textContent=++n</script>'))
    return
  }
  if (pathname === '/about') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(html('<h1>About Vanilla JavaScript</h1><p>A direct Node.js benchmark route.</p>'))
    return
  }
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(html('<h1>404</h1>'))
})

server.listen(3002, '127.0.0.1', () => {
  console.log('Vanilla benchmark at http://127.0.0.1:3002')
})

<?php
declare(strict_types=1);
// @vesk-generated Node sidecar fallback — the route imports JS-only modules.

return [
  'config' => [],
  'methods' => [],
  'handle' => static function (\Vesk\Rt\VeskRequest $req, array $params) {
    $base = dirname(__DIR__) . '/node-api-reference';
    $runner = $base . '/run.mjs';
    $handler = $base . '/slint-probe.js';
    if (!is_file($runner) || !is_file($handler)) {
      return \Vesk\Rt\VeskResponse::json(['error' => 'Node fallback is not deployed'], ['status' => 501]);
    }
    $headers = [];
    foreach ($req->headers as $key => $value) {
      $headers[(string)$key] = is_array($value) ? implode(', ', array_map('strval', $value)) : (string)$value;
    }
    $payload = json_encode([
      'handler' => $handler,
      'method' => $req->method,
      'url' => $req->url,
      'headers' => $headers,
      'body' => base64_encode($req->text()),
    ]);
    $node = getenv('VESK_NODE_BIN') ?: 'node';
    $process = @proc_open([$node, $runner], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($process)) {
      return \Vesk\Rt\VeskResponse::json(['error' => 'Unable to start Node fallback'], ['status' => 501]);
    }
    fwrite($pipes[0], (string)$payload);
    fclose($pipes[0]);
    $out = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    $err = stream_get_contents($pipes[2]);
    fclose($pipes[2]);
    proc_close($process);
    $data = json_decode((string)$out, true);
    if (!is_array($data)) {
      return \Vesk\Rt\VeskResponse::json(['error' => 'Node fallback failed', 'detail' => trim((string)($err ?: $out))], ['status' => 502]);
    }
    $responseHeaders = is_array($data['headers'] ?? null) ? $data['headers'] : [];
    return \Vesk\Rt\VeskResponse::make(base64_decode((string)($data['body'] ?? '')), [
      'status' => (int)($data['status'] ?? 200),
      'headers' => $responseHeaders,
    ]);
  },
];

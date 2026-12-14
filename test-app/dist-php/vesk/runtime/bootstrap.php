<?php
declare(strict_types=1);

function vesk_cfg(string $root): array {
  $cfg = require $root . '/vesk/config.php';
  if (!is_array($cfg)) $cfg = [];
  return $cfg;
}

function vesk_env(string $root, string $key, ?string $default = null): ?string {
  static $loaded = false;
  static $env = [];
  if (!$loaded) {
    $loaded = true;
    $file = $root . '/.env';
    if (is_file($file) && is_readable($file)) {
      $lines = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
      foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) continue;
        $pos = strpos($line, '=');
        if ($pos === false) continue;
        $k = trim(substr($line, 0, $pos));
        $v = trim(substr($line, $pos + 1));
        if (strlen($v) >= 2) {
          $first = $v[0];
          $last = $v[strlen($v) - 1];
          if (($first === '"' && $last === '"') || ($first === "'" && $last === "'")) $v = substr($v, 1, -1);
        }
        $env[$k] = $v;
      }
    }
  }
  if (array_key_exists($key, $env)) return $env[$key];
  $v = getenv($key);
  if ($v !== false) return (string)$v;
  return $default;
}

function vesk_headers_lower(): array {
  $out = [];
  foreach ($_SERVER as $k => $v) {
    if (str_starts_with($k, 'HTTP_')) {
      $name = strtolower(str_replace('_', '-', substr($k, 5)));
      $out[$name] = is_array($v) ? implode(',', $v) : (string)$v;
    }
  }
  if (isset($_SERVER['CONTENT_TYPE'])) $out['content-type'] = (string)$_SERVER['CONTENT_TYPE'];
  if (isset($_SERVER['CONTENT_LENGTH'])) $out['content-length'] = (string)$_SERVER['CONTENT_LENGTH'];
  return $out;
}

function vesk_base_path(array $cfg): string {
  $bp = (string)($cfg['basePath'] ?? '/');
  if ($bp === '' || $bp === '/') return '';
  return '/' . trim($bp, '/');
}

function vesk_request_path(array $cfg): string {
  $uri = (string)($_SERVER['REQUEST_URI'] ?? '/');
  $q = strpos($uri, '?');
  $path = $q === false ? $uri : substr($uri, 0, $q);
  $path = '/' . ltrim($path, '/');
  $base = vesk_base_path($cfg);
  if ($base !== '' && str_starts_with($path, $base)) {
    $path = substr($path, strlen($base));
    if ($path === '' || $path === false) $path = '/';
  }
  $path = rawurldecode($path);
  $path = preg_replace('#/+#', '/', $path) ?: '/';
  if ($path !== '/' && str_ends_with($path, '/')) $path = rtrim($path, '/');
  return $path === '' ? '/' : $path;
}

function vesk_json(array $data, int $status = 200, array $headers = []): void {
  http_response_code($status);
  header('Content-Type: application/json; charset=utf-8');
  foreach ($headers as $k => $v) header($k . ': ' . $v);
  echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
}

function vesk_html(string $html, int $status = 200, array $headers = []): void {
  http_response_code($status);
  header('Content-Type: text/html; charset=utf-8');
  foreach ($headers as $k => $v) header($k . ': ' . $v);
  echo $html;
}

function vesk_send_file(string $file, array $headers = []): void {
  $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
  $mime = [
    'html' => 'text/html; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'js' => 'application/javascript; charset=utf-8',
    'mjs' => 'application/javascript; charset=utf-8', 'json' => 'application/json; charset=utf-8', 'svg' => 'image/svg+xml',
    'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif', 'webp' => 'image/webp',
    'ico' => 'image/x-icon', 'txt' => 'text/plain; charset=utf-8', 'woff' => 'font/woff', 'woff2' => 'font/woff2',
    'wasm' => 'application/wasm', 'map' => 'application/json',
  ][$ext] ?? 'application/octet-stream';
  header('Content-Type: ' . $mime);
  header('Content-Length: ' . (string)filesize($file));
  foreach ($headers as $k => $v) header($k . ': ' . $v);
  readfile($file);
}

function vesk_match_route(string $pattern, string $path): ?array {
  $ok = @preg_match('#' . $pattern . '#', $path, $m);
  if ($ok !== 1) return null;
  $params = [];
  foreach ($m as $k => $v) {
    if (is_string($k)) $params[$k] = $v;
  }
  return $params;
}

function vesk_load_routes(string $root): array {
  $data = require $root . '/vesk/routes.php';
  return is_array($data) ? $data : ['routes' => [], 'prerendered' => []];
}

function vesk_parse_body(array $headers): array {
  $ct = strtolower((string)($headers['content-type'] ?? ''));
  $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
  $raw = file_get_contents('php://input') ?: '';
  $json = null;
  $form = $_POST;
  if (str_contains($ct, 'application/json')) {
    $decoded = json_decode($raw, true);
    if (is_array($decoded)) $json = $decoded;
  } elseif (str_contains($ct, 'application/x-www-form-urlencoded')) {
    parse_str($raw, $parsed);
    if (is_array($parsed)) $form = $parsed;
  }
  return ['raw' => $raw, 'json' => $json, 'form' => $form, 'files' => $_FILES];
}

function vesk_session_start_safe(array $cfg): void {
  if (session_status() === PHP_SESSION_ACTIVE) return;
  $name = (string)($cfg['sessionName'] ?? 'vesk_session');
  session_name($name);
  $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
  session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'httponly' => true,
    'secure' => $secure,
    'samesite' => 'Lax',
  ]);
  @session_start();
}

function vesk_csrf_token(array $cfg): string {
  vesk_session_start_safe($cfg);
  if (empty($_SESSION['_vesk_csrf'])) $_SESSION['_vesk_csrf'] = bin2hex(random_bytes(16));
  return (string)$_SESSION['_vesk_csrf'];
}

function vesk_csrf_check(array $cfg, array $headers): bool {
  $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
  if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) return true;
  $origin = (string)($headers['origin'] ?? '');
  if ($origin === '') return true;
  $originHost = parse_url($origin, PHP_URL_HOST) ?: '';
  $requestHost = explode(':', (string)($_SERVER['HTTP_HOST'] ?? ''))[0];
  if ($originHost !== '' && $requestHost !== '' && strcasecmp((string)$originHost, $requestHost) === 0) return true;
  $token = (string)($headers['x-vesk-csrf'] ?? ($_POST['_csrf'] ?? ''));
  $session = (string)($_SESSION['_vesk_csrf'] ?? '');
  return $token !== '' && $session !== '' && hash_equals($session, $token);
}

function vesk_db(array $cfg): ?PDO {
  $dsn = vesk_env((string)($cfg['_root'] ?? ''), 'VESK_DB_DSN');
  if (!$dsn) return null;
  $user = vesk_env((string)($cfg['_root'] ?? ''), 'VESK_DB_USER', '') ?? '';
  $pass = vesk_env((string)($cfg['_root'] ?? ''), 'VESK_DB_PASS', '') ?? '';
  return new PDO($dsn, $user, $pass, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
  ]);
}

function vesk_health(string $root, array $cfg): void {
  $checks = [
    'php' => PHP_VERSION,
    'php_satisfies' => version_compare(PHP_VERSION, (string)($cfg['minimumPhp'] ?? '8.2.0'), '>='),
    'ext_json' => extension_loaded('json'),
    'ext_pdo' => extension_loaded('pdo'),
    'ext_pdo_mysql' => extension_loaded('pdo_mysql'),
    'root_readable' => is_readable($root . '/index.php'),
    'storage_writable' => is_writable($root . '/storage'),
    'manifest' => is_file($root . '/vesk/routes.php'),
  ];
  $ok = !in_array(false, $checks, true);
  vesk_json(['ok' => $ok, 'checks' => $checks], $ok ? 200 : 500);
}

function vesk_security_defaults(array $cfg): array {
  $sec = is_array($cfg['security'] ?? null) ? $cfg['security'] : [];
  $out = [];
  foreach ($sec as $name => $value) {
    if ($value === false || $value === null || $value === '') continue;
    $out[(string)$name] = (string)$value;
  }
  return $out;
}

function vesk_normalize_path(string $path): string {
  if ($path === '') return '/';
  $q = strpos($path, '?');
  if ($q !== false) $path = substr($path, 0, $q);
  $path = '/' . ltrim($path, '/');
  $path = rawurldecode($path);
  $path = preg_replace('#/+#', '/', $path) ?: '/';
  if ($path !== '/' && str_ends_with($path, '/')) $path = rtrim($path, '/');
  return $path === '' ? '/' : $path;
}

function vesk_handle_request(string $root): void {
  $cfg = vesk_cfg($root);
  $cfg['_root'] = $root;
  $path = vesk_request_path($cfg);
  $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
  $headers = vesk_headers_lower();
  $debug = vesk_env($root, 'VESK_APP_DEBUG', 'false') === 'true';
  $secDefaults = vesk_security_defaults($cfg);
  foreach ($secDefaults as $name => $value) header($name . ': ' . $value);

  $healthPath = (string)($cfg['healthPath'] ?? '/__vesk/health');
  if ($healthPath === '' || $healthPath[0] !== '/') $healthPath = '/__vesk/health';
  if ($path === $healthPath) {
    vesk_health($root, $cfg);
    return;
  }

  if ($method === 'OPTIONS' && !($path === '/api' || str_starts_with($path, '/api/'))) {
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Vesk-CSRF, X-Requested-With');
    http_response_code(204);
    return;
  }

  $publicFile = $root . '/public' . $path;
  if ($path !== '/' && is_file($publicFile)) {
    vesk_send_file($publicFile);
    return;
  }
  if (str_starts_with($path, '/_vesk/static/')) {
    $alt = $root . '/public/assets/' . substr($path, strlen('/_vesk/static/'));
    if (is_file($alt)) {
      vesk_send_file($alt);
      return;
    }
  }

  $runtimeFile = $root . '/vesk/runtime/php-api.php';
  if (!is_file($runtimeFile)) {
    vesk_handle_request_legacy($root);
    return;
  }
  require_once $runtimeFile;

  $__maxBody = (int)($cfg['maxBodyBytes'] ?? 1048576);
  if ($__maxBody > 0 && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $__maxBody) {
    $__tooLarge = \Vesk\Rt\VeskResponse::json(
      ['error' => 'Request body exceeds limit (' . $__maxBody . ' bytes)'],
      ['status' => 413]
    );
    $__tooLarge->applySecurityDefaults(is_array($cfg['security'] ?? null) ? $cfg['security'] : []);
    \Vesk\Rt\VeskResponse::send($__tooLarge);
    return;
  }

  $routes = vesk_load_routes($root);
  $prerendered = is_array($routes['prerendered'] ?? null) ? $routes['prerendered'] : [];
  $actionMap = [];
  $actionMapFile = $root . '/vesk/actions.php';
  if (is_file($actionMapFile)) {
    try { $loadedActions = require $actionMapFile; if (is_array($loadedActions)) $actionMap = $loadedActions; } catch (\Throwable $e) { $actionMap = []; }
  }

  $renderBoundary = function (string $kind, string $path) use ($root, $routes): ?\Vesk\Rt\VeskResponse {
    $list = is_array($routes['boundaries'][$kind] ?? null) ? $routes['boundaries'][$kind] : [];
    $best = null;
    $bestLen = -1;
    foreach ($list as $entry) {
      if (!is_array($entry)) continue;
      $prefix = (string)($entry['prefix'] ?? '');
      if ($prefix !== '' && $path !== $prefix && !str_starts_with($path, $prefix . '/')) continue;
      $len = strlen($prefix);
      if ($len > $bestLen) { $best = $entry; $bestLen = $len; }
    }
    if ($best === null) return null;
    $file = (string)($best['file'] ?? '');
    $full = $file === '' ? '' : (str_starts_with($file, '/') ? $file : $root . '/' . $file);
    if ($full === '' || !is_file($full)) return null;
    $html = file_get_contents($full);
    if (!is_string($html)) return null;
    $html = str_replace('__VESK_BOUNDARY_URL__', htmlspecialchars($path, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'), $html);
    if ($kind === 'error') {
      $html = str_replace(
        ['__VESK_BOUNDARY_ERROR__', '__VESK_BOUNDARY_STACK__'],
        ['Internal Server Error', ''],
        $html
      );
      // Match the Node SSR marker so hydration keeps the sanitized payload
      // instead of re-throwing the original message on the client.
      $html = str_replace(
        '<div id="root">',
        '<div id="root"><!--vesk-ssr-error:Internal%20Server%20Error-->',
        $html
      );
    }
    return \Vesk\Rt\VeskResponse::html($html, ['status' => $kind === 'error' ? 500 : 404]);
  };

  $req = \Vesk\Rt\VeskRequest::fromGlobals([], []);
  $previous = \Vesk\Rt\resolve_previous_route($req->headers, $req->url);
  $req->previousRoute = $previous['route'];
  $req->previousRouteInfo = [
    'route' => $previous['route'],
    'source' => $previous['source'],
    'headers' => new \Vesk\Rt\HeaderMap($req->headers),
  ];
  $GLOBALS['__vesk_request'] = $req;

  $events = [];
  $eventsFile = $root . '/vesk/events.php';
  if (is_file($eventsFile)) {
    try { $loaded = require $eventsFile; if (is_array($loaded)) $events = $loaded; } catch (\Throwable $e) { $events = []; }
  }
  if (isset($events['onStart']) && !\Vesk\Rt\getServerContext('__vesk_events_started')) {
    \Vesk\Rt\setServerContext('__vesk_events_started', true);
    try { \Vesk\Rt\run_event_handler($events['onStart'], new \Vesk\Rt\ServerEventContext($req)); } catch (\Throwable $e) {}
  }
  if (isset($events['onRequest'])) {
    try { \Vesk\Rt\run_event_handler($events['onRequest'], new \Vesk\Rt\ServerEventContext($req)); } catch (\Throwable $e) {}
  }

  $serverLocals = \Vesk\Rt\server_store_all();
  $pluginLocals = is_array($cfg['pluginLocals'] ?? null) ? $cfg['pluginLocals'] : [];
  $locals = array_merge($serverLocals, $pluginLocals);
  $ctx = new \Vesk\Rt\MiddlewareContext($req, $locals);
  foreach ((array)($cfg['pluginHeaders'] ?? []) as $name => $value) $ctx->header($name, $value);

  $dispatchDepth = 0;
  $runHandler = function (array $route, array $params, string $path) use ($root, $cfg, $req, $ctx, $method, $headers): \Vesk\Rt\VeskResponse {
    $routePath = (string)($route['path'] ?? $path);
    if (str_starts_with($routePath, '/api')) $routePath = substr($routePath, 4);
    $nameSource = trim($routePath, '/');
    $apiName = preg_replace('#[^a-zA-Z0-9_\-]#', '_', $nameSource);
    if (!is_string($apiName) || $apiName === '') $apiName = 'index';
    $handler = $root . '/vesk/api/' . $apiName . '.php';
    if (!is_file($handler)) {
      return \Vesk\Rt\VeskResponse::json([
        'error' => 'API route not compiled for PHP target',
        'path' => $path,
        'route' => $routePath,
      ], ['status' => 501]);
    }
    $req->params = $params;
    $req->locals = $ctx->locals;
    vesk_session_start_safe($cfg);
    try {
      $module = require $handler;
    } catch (\Throwable $e) {
      return \Vesk\Rt\VeskResponse::fromThrowable($e);
    }
    if (is_array($module) && isset($module['handle']) && is_callable($module['handle'])) {
      $moduleConfig = is_array($module['config'] ?? null) ? $module['config'] : [];
      if (($moduleConfig['csrf'] ?? true) !== false && !vesk_csrf_check($cfg, $headers)) {
        return \Vesk\Rt\VeskResponse::json(['error' => 'CSRF validation failed'], ['status' => 403]);
      }
      try {
        $response = $module['handle']($req, $params);
      } catch (\Throwable $e) {
        $response = \Vesk\Rt\VeskResponse::fromThrowable($e);
      }
      if (!$response instanceof \Vesk\Rt\VeskResponse) $response = \Vesk\Rt\VeskResponse::fromValue($response);
      return $ctx->applyTo($response);
    }
    return \Vesk\Rt\VeskResponse::json(['error' => 'Invalid PHP API handler', 'route' => $routePath], ['status' => 500]);
  };

  $dispatch = null;
  $executeApi = function (string $path) use (&$dispatch, &$runHandler, $routes, $req, $ctx, $root): ?\Vesk\Rt\VeskResponse {
    $match = null;
    $params = [];
    foreach ((array)($routes['routes'] ?? []) as $route) {
      if (!is_array($route) || ($route['type'] ?? '') !== 'api') continue;
      $m = vesk_match_route((string)($route['regex'] ?? ''), $path);
      if ($m === null) continue;
      $match = $route;
      $params = $m;
      break;
    }
    if ($match === null) return null;
    $routePath = (string)($match['path'] ?? $path);
    if (str_starts_with($routePath, '/api')) $routePath = substr($routePath, 4);
    $nameSource = trim($routePath, '/');
    $apiName = preg_replace('#[^a-zA-Z0-9_\-]#', '_', $nameSource);
    if (!is_string($apiName) || $apiName === '') $apiName = 'index';
    $req->params = $params;
    $req->locals = $ctx->locals;
    $mwFile = $root . '/vesk/middleware/' . $apiName . '.php';
    if (is_file($mwFile)) {
      try { $chain = require $mwFile; } catch (\Throwable $e) { $chain = []; }
      if (is_array($chain) && count($chain) > 0) {
        $result = \Vesk\Rt\run_middleware($chain, $ctx, function (mixed $rewrite, mixed $c) use (&$dispatch, &$runHandler, $match, $params, $path) {
          if (is_string($rewrite) && $rewrite !== '') {
            return $dispatch ? $dispatch($rewrite) : null;
          }
          return $runHandler($match, $params, $path);
        });
        return $result['response'] ?? null;
      }
    }
    return $runHandler($match, $params, $path);
  };

  $GLOBALS['__vesk_ssr_internal_fetch'] = function (string $url, array $options = []) use (&$executeApi): array {
    $parts = parse_url($url);
    $target = is_array($parts) && isset($parts['path']) && $parts['path'] !== '' ? (string)$parts['path'] : $url;
    if (!str_starts_with($target, '/')) $target = '/' . $target;
    if (is_array($parts) && isset($parts['query']) && $parts['query'] !== '') $_SERVER['QUERY_STRING'] = (string)$parts['query'];
    $resp = $executeApi($target);
    if (!$resp instanceof \Vesk\Rt\VeskResponse) return ['status' => 404, 'body' => '', 'contentType' => ''];
    $contentType = '';
    foreach ($resp->headers as $name => $value) {
      if (strcasecmp((string)$name, 'content-type') === 0) $contentType = (string)$value;
    }
    return ['status' => $resp->status, 'body' => $resp->body, 'contentType' => $contentType];
  };

  $renderSsrPage = function (array $route, array $params, string $path) use ($root, $renderBoundary, $method, $debug): \Vesk\Rt\VeskResponse {
    $ssrFile = $root . '/' . ltrim((string)$route['phpSsr'], '/');
    if (!is_file($ssrFile)) {
      return \Vesk\Rt\VeskResponse::html('Internal Server Error', ['status' => 500]);
    }
    try {
      $module = require $ssrFile;
      if (!is_array($module) || !isset($module['render']) || !is_callable($module['render'])) {
        throw new \RuntimeException('Invalid PHP SSR module: ' . (string)$route['path']);
      }
      $html = $module['render'](['params' => $params, 'url' => $path]);
      $response = \Vesk\Rt\VeskResponse::html((string)$html, ['status' => 200]);
      return $method === 'HEAD' ? $response->withoutBody() : $response;
    } catch (\Vesk\Rt\NotFoundException $e) {
      $notFoundBoundary = $renderBoundary('not-found', $path);
      if ($notFoundBoundary instanceof \Vesk\Rt\VeskResponse) {
        return $method === 'HEAD' ? $notFoundBoundary->withoutBody() : $notFoundBoundary;
      }
      return \Vesk\Rt\VeskResponse::html('<!doctype html><html><head><meta charset="utf-8"><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>', ['status' => 404]);
    } catch (\Throwable $e) {
      $errorBoundary = $renderBoundary('error', $path);
      if ($errorBoundary instanceof \Vesk\Rt\VeskResponse) {
        return $method === 'HEAD' ? $errorBoundary->withoutBody() : $errorBoundary;
      }
      $detail = $debug ? htmlspecialchars($e->getMessage(), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') : 'Internal Server Error';
      return \Vesk\Rt\VeskResponse::html('<!doctype html><html><head><meta charset="utf-8"><title>Internal Server Error</title></head><body><h1>500 Internal Server Error</h1><p>' . $detail . '</p></body></html>', ['status' => 500]);
    }
  };

  $dispatch = function (string $path) use (&$dispatch, &$executeApi, $renderBoundary, $renderSsrPage, $ctx, $routes, $prerendered, $method, $debug, $root, $headers, $actionMap) {
    $path = vesk_normalize_path($path);
    if (str_starts_with($path, '/_vesk/action/')) {
      $actionId = rawurldecode(substr($path, strlen('/_vesk/action/')));
      $isFetch = !str_contains(strtolower((string)($headers['accept'] ?? '')), 'text/html');
      $referer = (string)($headers['referer'] ?? '/');
      $refererParts = parse_url($referer);
      $returnTo = is_array($refererParts) ? (string)($refererParts['path'] ?? '/') : '/';
      if ($returnTo === '' || $returnTo[0] !== '/') $returnTo = '/';
      $rel = is_string($actionMap[$actionId] ?? null) ? $actionMap[$actionId] : '';
      $ssrFile = $rel === '' ? '' : $root . '/' . ltrim($rel, '/');
      $action = null;
      if ($ssrFile !== '' && is_file($ssrFile)) {
        try { require $ssrFile; } catch (\Throwable $e) { $action = null; }
        $action = \Vesk\Rt\getAction($actionId);
      }
      if (!is_array($action)) {
        return $isFetch
          ? \Vesk\Rt\VeskResponse::json(['error' => 'Action not found'], ['status' => 404])
          : \Vesk\Rt\VeskResponse::html('Action not found', ['status' => 404]);
      }
      $body = vesk_parse_body($headers);
      $input = is_array($body['json'] ?? null) ? $body['json'] : (is_array($body['form'] ?? null) ? $body['form'] : []);
      $issues = \Vesk\Rt\validateActionInput($action, $input);
      if (count($issues) > 0) {
        if ($isFetch) return \Vesk\Rt\VeskResponse::json(['ok' => false, 'issues' => $issues], ['status' => 200]);
        $GLOBALS['__vesk_action_errors'] = \Vesk\Rt\issuesToFieldMap($issues);
        try { $response = $dispatch($returnTo); } finally { unset($GLOBALS['__vesk_action_errors']); }
        return $response instanceof \Vesk\Rt\VeskResponse ? $response : \Vesk\Rt\VeskResponse::html('Validation failed', ['status' => 500]);
      }
      try {
        $result = is_callable($action['execute'] ?? null) ? $action['execute']($input) : null;
        if ($isFetch) {
          $data = $result === null ? null : json_decode(\Vesk\Rt\json_encode_value($result), true);
          return \Vesk\Rt\VeskResponse::json(['ok' => true, 'data' => $data], ['status' => 200]);
        }
        return \Vesk\Rt\VeskResponse::redirect($returnTo, 303);
      } catch (\Throwable $e) {
        $message = $debug ? $e->getMessage() : 'Action failed';
        if ($isFetch) return \Vesk\Rt\VeskResponse::json(['ok' => false, 'error' => $message], ['status' => 500]);
        return \Vesk\Rt\VeskResponse::html($message, ['status' => 500]);
      }
    }
    foreach ($prerendered as $entry) {
      if (!is_array($entry) || ($entry['path'] ?? null) !== $path) continue;
      $file = (string)($entry['file'] ?? '');
      $full = $file === '' ? '' : (str_starts_with($file, '/') ? $file : dirname(__DIR__, 2) . '/' . $file);
      if ($full === '' || !is_file($full)) break;
      $html = file_get_contents($full);
      $response = \Vesk\Rt\VeskResponse::html(is_string($html) ? $html : '', ['status' => 200]);
      return $method === 'HEAD' ? $response->withoutBody() : $response;
    }
    $api = $executeApi($path);
    if ($api instanceof \Vesk\Rt\VeskResponse) return $api;
    foreach ((array)($routes['routes'] ?? []) as $route) {
      if (!is_array($route) || ($route['type'] ?? '') !== 'ssr') continue;
      $m = vesk_match_route((string)($route['regex'] ?? ''), $path);
      if ($m === null) continue;
      if (!empty($route['phpSsr'])) {
        $ssrFile = $root . '/' . ltrim((string)$route['phpSsr'], '/');
        if (is_file($ssrFile)) {
          if (!empty($route['phpSsrMiddleware'])) {
            $mwFile = $root . '/' . ltrim((string)$route['phpSsrMiddleware'], '/');
            if (is_file($mwFile)) {
              try { $chain = require $mwFile; } catch (\Throwable $e) { $chain = []; }
              if (is_array($chain) && count($chain) > 0) {
                $result = \Vesk\Rt\run_middleware($chain, $ctx, function (mixed $rewrite, mixed $c) use (&$dispatch, $renderSsrPage, $route, $m, $path) {
                  if (is_string($rewrite) && $rewrite !== '') {
                    return $dispatch ? $dispatch($rewrite) : null;
                  }
                  return $renderSsrPage($route, $m, $path);
                });
                if (isset($result['response']) && $result['response'] instanceof \Vesk\Rt\VeskResponse) {
                  return $result['response'];
                }
              }
            }
          }
          return $renderSsrPage($route, $m, $path);
        }
      }
      $isDynamic = !empty($route['dynamic']);
      $status = $isDynamic ? 501 : 500;
      $msg = $isDynamic ? 'This dynamic SSR route is not available on the PHP target without prerendering.' : 'This page could not be rendered during the PHP build.';
      if ($debug) return \Vesk\Rt\VeskResponse::json(['error' => $msg, 'path' => $path, 'route' => $route['path'] ?? null], ['status' => $status]);
      if (!$isDynamic) {
        $errorBoundary = $renderBoundary('error', $path);
        if ($errorBoundary instanceof \Vesk\Rt\VeskResponse) {
          return $method === 'HEAD' ? $errorBoundary->withoutBody() : $errorBoundary;
        }
      }
      return \Vesk\Rt\VeskResponse::html('<!doctype html><html><head><meta charset="utf-8"><title>' . ($status === 501 ? 'Not Implemented' : 'Internal Server Error') . '</title></head><body><h1>' . ($status === 501 ? '501 Not Implemented' : '500 Internal Server Error') . '</h1><p>' . htmlspecialchars($msg, ENT_QUOTES, 'UTF-8') . '</p></body></html>', ['status' => $status]);
    }
    $boundary = $renderBoundary('not-found', $path);
    if ($boundary instanceof \Vesk\Rt\VeskResponse) {
      return $method === 'HEAD' ? $boundary->withoutBody() : $boundary;
    }
    $notFound = __DIR__ . '/../prerendered/404.html';
    if (is_file($notFound)) {
      $html = file_get_contents($notFound);
      return \Vesk\Rt\VeskResponse::html(is_string($html) ? $html : '', ['status' => 404]);
    }
    return \Vesk\Rt\VeskResponse::html('<!doctype html><html><head><meta charset="utf-8"><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>', ['status' => 404]);
  };

  $response = null;
  $rootMwFile = $root . '/vesk/middleware.php';
  if (is_file($rootMwFile)) {
    try { $rootChain = require $rootMwFile; } catch (\Throwable $e) { $rootChain = []; }
    if (is_array($rootChain) && count($rootChain) > 0) {
      $result = \Vesk\Rt\run_middleware($rootChain, $ctx, function (mixed $rewrite, mixed $c) use (&$dispatch, $path) {
        return $dispatch ? $dispatch(is_string($rewrite) && $rewrite !== '' ? $rewrite : $path) : null;
      });
      $response = $result['response'] ?? null;
    }
  }
  if (!$response instanceof \Vesk\Rt\VeskResponse) $response = $dispatch($path);
  $response->applySecurityDefaults($secDefaults);
  \Vesk\Rt\VeskResponse::send($response);
}

function vesk_handle_request_legacy(string $root): void {
  $cfg = vesk_cfg($root);
  $cfg['_root'] = $root;
  $path = vesk_request_path($cfg);
  $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
  $headers = vesk_headers_lower();
  $debug = vesk_env($root, 'VESK_APP_DEBUG', 'false') === 'true';

  header('X-Content-Type-Options: nosniff');
  header('X-Frame-Options: SAMEORIGIN');
  header('Referrer-Policy: strict-origin-when-cross-origin');

  $healthPath = (string)($cfg['healthPath'] ?? '/__vesk/health');
  if ($healthPath === '' || $healthPath[0] !== '/') $healthPath = '/__vesk/health';
  if ($path === $healthPath) {
    vesk_health($root, $cfg);
    return;
  }

  if ($method === 'OPTIONS' && !($path === '/api' || str_starts_with($path, '/api/'))) {
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Vesk-CSRF, X-Requested-With');
    http_response_code(204);
    return;
  }

  // Serve existing public file directly when fronted by PHP built-in server.
  $publicFile = $root . '/public' . $path;
  if ($path !== '/' && is_file($publicFile)) {
    vesk_send_file($publicFile);
    return;
  }
  // Compat: built client/runtime may request /_vesk/static/* while PHP package stores assets under /public/assets/*.
  if (str_starts_with($path, '/_vesk/static/')) {
    $alt = $root . '/public/assets/' . substr($path, strlen('/_vesk/static/'));
    if (is_file($alt)) {
      vesk_send_file($alt);
      return;
    }
  }

  $routes = vesk_load_routes($root);
  $prerendered = is_array($routes['prerendered'] ?? null) ? $routes['prerendered'] : [];

  // HEAD maps to GET for static/prerendered.
  $effectiveMethod = $method === 'HEAD' ? 'GET' : $method;

  foreach ($prerendered as $entry) {
    if (!is_array($entry)) continue;
    if (($entry['path'] ?? null) !== $path) continue;
    $file = $root . '/' . ltrim((string)($entry['file'] ?? ''), '/');
    if (!is_file($file)) break;
    if ($method === 'HEAD') {
      header('Content-Type: text/html; charset=utf-8');
      header('Content-Length: ' . (string)filesize($file));
      http_response_code(200);
      return;
    }
    vesk_send_file($file);
    return;
  }

  // API route: dispatch to a compiled PHP handler if present.
  if ($path === '/api' || str_starts_with($path, '/api/')) {
    $apiRoute = null;
    $params = [];
    foreach ((array)($routes['routes'] ?? []) as $route) {
      if (!is_array($route) || ($route['type'] ?? '') !== 'api') continue;
      $m = vesk_match_route((string)($route['regex'] ?? ''), $path);
      if ($m === null) continue;
      $apiRoute = $route;
      $params = $m;
      break;
    }
    $routePath = is_array($apiRoute) ? (string)($apiRoute['path'] ?? $path) : $path;
    if ($routePath === '/api' || str_starts_with($routePath, '/api/')) $routePath = substr($routePath, 4);
    $nameSource = trim($routePath, '/');
    // Mirrors phpHandlerName() in @vesk/php-api so the file written at build
    // time is the one looked up here.
    $apiName = preg_replace('#[^a-zA-Z0-9_\-]#', '_', $nameSource) ?: 'index';
    $handler = $root . '/vesk/api/' . $apiName . '.php';
    if (!is_file($handler)) {
      vesk_json([
        'error' => 'API route not compiled for PHP target',
        'path' => $path,
        'route' => $routePath,
        'hint' => 'Rebuild with: vesk build --target php (the handler is generated from the TypeScript route).'
      ], 501);
      return;
    }
    vesk_session_start_safe($cfg);
    // The handler evaluates \Vesk\Rt\export_config() at include time, so the
    // runtime must be loaded first.
    $runtimeFile = $root . '/vesk/runtime/php-api.php';
    if (is_file($runtimeFile)) require_once $runtimeFile;
    try {
      $module = require $handler;
    } catch (\Throwable $e) {
      if (class_exists(\Vesk\Rt\VeskResponse::class)) {
        \Vesk\Rt\VeskResponse::send(\Vesk\Rt\VeskResponse::fromThrowable($e));
      } else {
        vesk_json(['error' => 'Internal Server Error'], 500);
      }
      return;
    }
    if (is_array($module) && isset($module['handle']) && is_callable($module['handle'])) {
      $moduleConfig = is_array($module['config'] ?? null) ? $module['config'] : [];
      if (($moduleConfig['csrf'] ?? true) !== false && !vesk_csrf_check($cfg, $headers)) {
        vesk_json(['error' => 'CSRF validation failed'], 403);
        return;
      }
      if (!class_exists(\Vesk\Rt\VeskResponse::class)) {
        vesk_json(['error' => 'PHP API runtime is missing', 'hint' => 'vesk/runtime/php-api.php was not generated.'], 500);
        return;
      }
      try {
        $req = \Vesk\Rt\VeskRequest::fromGlobals($params, []);
        $outer = $GLOBALS['__vesk_request'] ?? null;
        if ($outer instanceof \Vesk\Rt\VeskRequest) {
          $req->previousRoute = $outer->previousRoute;
          $req->previousRouteInfo = $outer->previousRouteInfo;
        }
        $response = $module['handle']($req, $params);
        if (!$response instanceof \Vesk\Rt\VeskResponse) {
          $response = \Vesk\Rt\VeskResponse::fromValue($response);
        }
      } catch (\Throwable $e) {
        $response = \Vesk\Rt\VeskResponse::fromThrowable($e);
      }
      \Vesk\Rt\VeskResponse::send($response);
      return;
    }
    if (is_callable($module)) {
      if (!vesk_csrf_check($cfg, $headers)) {
        vesk_json(['error' => 'CSRF validation failed'], 403);
        return;
      }
      $ctx = [
        'root' => $root,
        'config' => $cfg,
        'path' => $path,
        'method' => $method,
        'headers' => $headers,
        'query' => $_GET,
        'cookies' => $_COOKIE,
        'params' => $params,
        'route' => $apiRoute,
        'body' => vesk_parse_body($headers),
        'csrfToken' => vesk_csrf_token($cfg),
        'db' => function () use ($cfg) { return vesk_db($cfg); },
        'json' => function (array $data, int $status = 200, array $headers = []) { vesk_json($data, $status, $headers); },
      ];
      $module($ctx);
      return;
    }
    vesk_json(['error' => 'Invalid PHP API handler', 'route' => $routePath], 500);
    return;
  }

  // SSR route manifest match (prerendered or unsupported dynamic)
  foreach ((array)($routes['routes'] ?? []) as $route) {
    if (!is_array($route) || ($route['type'] ?? '') !== 'ssr') continue;
    $params = vesk_match_route((string)($route['regex'] ?? ''), $path);
    if ($params === null) continue;
    // If prerendered exists we would have served it above; dynamic SSR cannot be executed in PHP.
    $isDynamic = !empty($route['dynamic']);
    $status = $isDynamic ? 501 : 404;
    $msg = $isDynamic
      ? 'This dynamic SSR route is not available on the PHP target without prerendering.'
      : 'Page not found.';
    if ($debug) {
      vesk_json(['error' => $msg, 'path' => $path, 'route' => $route['path'] ?? null, 'target' => 'php'], $status);
    } else {
      vesk_html('<!doctype html><html><head><meta charset="utf-8"><title>' . ($status === 501 ? 'Not Implemented' : 'Not Found') . '</title></head><body><h1>' . ($status === 501 ? '501 Not Implemented' : '404 Not Found') . '</h1><p>' . htmlspecialchars($msg, ENT_QUOTES, 'UTF-8') . '</p></body></html>', $status);
    }
    return;
  }

  // 404
  $notFound = $root . '/vesk/prerendered/404.html';
  if (is_file($notFound)) { vesk_send_file($notFound, []); return; }
  if ($debug) vesk_json(['error' => 'Not Found', 'path' => $path], 404);
  else vesk_html('<!doctype html><html><head><meta charset="utf-8"><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>', 404);
}

if (PHP_SAPI === 'cli' && realpath($_SERVER['argv'][0] ?? '') === realpath(__FILE__)) {
  $argv = $_SERVER['argv'] ?? [];
  if (in_array('--check', $argv, true)) {
    $root = dirname(__DIR__, 2);
    $cfg = vesk_cfg($root);
    $checks = [
      'php_version' => PHP_VERSION,
      'php_ok' => version_compare(PHP_VERSION, (string)($cfg['minimumPhp'] ?? '8.2.0'), '>='),
      'ext_json' => extension_loaded('json'),
      'ext_mbstring' => extension_loaded('mbstring'),
      'ext_pdo' => extension_loaded('pdo'),
      'storage_writable' => is_writable($root . '/storage'),
      'manifest' => is_file($root . '/vesk/routes.php'),
      'index' => is_file($root . '/index.php'),
    ];
    echo json_encode(['ok' => !in_array(false, $checks, true), 'checks' => $checks], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . PHP_EOL;
    exit(in_array(false, $checks, true) ? 1 : 0);
  }
}

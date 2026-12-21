/**
 * The PHP-side runtime for handlers compiled by `@vesk/php-api`.
 *
 * This is emitted verbatim into `vesk/runtime/php-api.php` by the adapter. It
 * mirrors the parts of `@vesk/runtime/server` that the API-route subset can
 * reach: request access, response construction, cookie/CORS helpers and the
 * small set of value helpers the emitter calls.
 *
 * The string is written with `String.raw` so PHP namespace backslashes survive
 * untouched. It contains no `${` sequences, so nothing is interpolated.
 */
export const PHP_API_RUNTIME: string = String.raw`<?php
declare(strict_types=1);

namespace Vesk\Rt;

// ── Errors ────────────────────────────────────────────────────────────────

final class NotFoundException extends \RuntimeException {}

final class HttpError extends \RuntimeException {
    public int $status;
    public function __construct(int $status, string $statusText = '') {
        $this->status = $status;
        parent::__construct($statusText !== '' ? $statusText : ('HTTP ' . $status));
    }
}

function throwNotFound(mixed $value = null): never {
    $message = is_string($value) && $value !== '' ? $value : 'Not Found';
    throw new NotFoundException($message);
}

// ── Server actions ────────────────────────────────────────────────────────

function action_rule(callable $validate, mixed $message): array {
    return ['validate' => $validate, 'message' => is_string($message) && $message !== '' ? $message : 'Invalid value'];
}

function required(mixed $message = null): array {
    return action_rule(static function (mixed $v): bool {
        return $v !== null && $v !== '';
    }, $message ?? 'This field is required');
}

function email(mixed $message = null): array {
    return action_rule(static function (mixed $v): bool {
        if ($v === null || $v === '') return true;
        return filter_var((string)$v, FILTER_VALIDATE_EMAIL) !== false;
    }, $message ?? 'Invalid email address');
}

function minLength(mixed $length, mixed $message = null): array {
    $n = (int)$length;
    return action_rule(static function (mixed $v) use ($n): bool {
        return $v === null || $v === '' || strlen((string)$v) >= $n;
    }, $message ?? ('Must be at least ' . $n . ' characters'));
}

function maxLength(mixed $length, mixed $message = null): array {
    $n = (int)$length;
    return action_rule(static function (mixed $v) use ($n): bool {
        return $v === null || $v === '' || strlen((string)$v) <= $n;
    }, $message ?? ('Must be at most ' . $n . ' characters'));
}

function custom(mixed $fn, mixed $message = null): array {
    return action_rule(static function (mixed $v) use ($fn): bool {
        return is_callable($fn) ? (bool)$fn($v) : false;
    }, $message ?? 'Invalid value');
}

function defineAction(mixed $idOrConfig, mixed $config = null): mixed {
    $id = null;
    $def = $idOrConfig;
    if (is_string($idOrConfig)) {
        $id = $idOrConfig;
        $def = $config;
    }
    if ($def instanceof PhpObject) $def = $def->getArrayCopy();
    if (!is_array($def)) {
        throw new \TypeError('defineAction(config) requires an object with an execute function');
    }
    if ($id === null) {
        $id = substr(hash('sha256', is_callable($def['execute'] ?? null) ? (string)(new \ReflectionFunction($def['execute'])) : json_encode_value($def)), 0, 12);
    }
    $def['id'] = $id;
    $def['url'] = '/_vesk/action/' . $id;
    $def['__veskAction'] = true;
    $GLOBALS['__vesk_actions'][$id] = $def;
    return PhpObject::from($def);
}

function getAction(string $id): ?array {
    $actions = $GLOBALS['__vesk_actions'] ?? [];
    return isset($actions[$id]) && is_array($actions[$id]) ? $actions[$id] : null;
}

function validateActionInput(array $def, array $input): array {
    $issues = [];
    $schema = $def['input'] ?? [];
    if ($schema instanceof PhpObject) $schema = $schema->getArrayCopy();
    if (!is_array($schema)) return $issues;
    foreach ($schema as $field => $ruleOrRules) {
        if (is_array($ruleOrRules) && is_callable($ruleOrRules['validate'] ?? null)) $rules = [$ruleOrRules];
        elseif (is_array($ruleOrRules)) $rules = $ruleOrRules;
        else $rules = [$ruleOrRules];
        foreach ($rules as $rule) {
            if ($rule instanceof PhpObject) $rule = $rule->getArrayCopy();
            if (!is_array($rule) || !is_callable($rule['validate'] ?? null)) continue;
            if (!$rule['validate']($input[$field] ?? null)) {
                $issues[] = ['field' => (string)$field, 'message' => (string)($rule['message'] ?? 'Invalid value')];
                break;
            }
        }
    }
    return $issues;
}

function issuesToFieldMap(array $issues): array {
    $map = [];
    foreach ($issues as $issue) {
        $field = is_array($issue) ? (string)($issue['field'] ?? '') : '';
        if ($field !== '' && !array_key_exists($field, $map)) $map[$field] = (string)($issue['message'] ?? 'Invalid value');
    }
    return $map;
}

// ── Object literals ───────────────────────────────────────────────────────

/**
 * Object literals compile to PhpObject so that an empty object serializes to
 * a JSON object (not an empty list) and property access behaves like JS.
 */
class PhpObject extends \ArrayObject implements \JsonSerializable {
    public static function from(array $entries): self {
        return new self($entries);
    }

    #[\ReturnTypeWillChange]
    public function jsonSerialize(): mixed {
        $out = $this->getArrayCopy();
        return $out === [] ? new \stdClass() : $out;
    }
}

final class PhpMap implements \Countable, \IteratorAggregate, \JsonSerializable {
    private array $entries = [];

    public function __construct(mixed $iterable = null) {
        if ($iterable === null) return;
        foreach (to_array($iterable) as $pair) {
            $values = array_values(to_array($pair));
            if (count($values) >= 2) $this->set($values[0], $values[1]);
        }
    }

    private static function key(mixed $key): int|string {
        if (is_int($key) || is_string($key)) return $key;
        if (is_bool($key)) return $key ? 1 : 0;
        if ($key === null) return 'null';
        if (is_float($key) || is_int($key)) return $key;
        return to_str($key);
    }

    public function get(mixed $key): mixed {
        $key = self::key($key);
        return array_key_exists($key, $this->entries) ? $this->entries[$key] : null;
    }

    public function set(mixed $key, mixed $value): self {
        $this->entries[self::key($key)] = $value;
        return $this;
    }

    public function has(mixed $key): bool {
        return array_key_exists(self::key($key), $this->entries);
    }

    public function delete(mixed $key): bool {
        $key = self::key($key);
        if (!array_key_exists($key, $this->entries)) return false;
        unset($this->entries[$key]);
        return true;
    }

    public function clear(): void {
        $this->entries = [];
    }

    public function keys(): array {
        return array_keys($this->entries);
    }

    public function values(): array {
        return array_values($this->entries);
    }

    public function entries(): array {
        $out = [];
        foreach ($this->entries as $key => $value) $out[] = [$key, $value];
        return $out;
    }

    public function forEach(callable $fn): void {
        foreach ($this->entries as $key => $value) $fn($value, $key, $this);
    }

    public function offsetExists(mixed $offset): bool {
        return $this->has($offset);
    }

    public function offsetGet(mixed $offset): mixed {
        return $this->get($offset);
    }

    public function offsetSet(mixed $offset, mixed $value): void {
        $this->set($offset, $value);
    }

    public function offsetUnset(mixed $offset): void {
        $this->delete($offset);
    }

    public function count(): int {
        return count($this->entries);
    }

    public function getIterator(): \Traversable {
        return new \ArrayIterator($this->entries);
    }

    #[\ReturnTypeWillChange]
    public function jsonSerialize(): mixed {
        return $this->entries === [] ? new \stdClass() : $this->entries;
    }
}

final class PhpSet implements \Countable, \IteratorAggregate, \JsonSerializable {
    private array $values = [];

    public function __construct(mixed $iterable = null) {
        if ($iterable === null) return;
        foreach (to_array($iterable) as $value) $this->add($value);
    }

    private static function key(mixed $value): string {
        if (is_string($value)) return 's:' . $value;
        if (is_int($value)) return 'i:' . $value;
        if (is_float($value)) return 'f:' . $value;
        if (is_bool($value)) return 'b:' . ($value ? '1' : '0');
        if ($value === null) return 'n:';
        return 'o:' . to_str($value);
    }

    public function add(mixed $value): self {
        $this->values[self::key($value)] = $value;
        return $this;
    }

    public function has(mixed $value): bool {
        return array_key_exists(self::key($value), $this->values);
    }

    public function delete(mixed $value): bool {
        $key = self::key($value);
        if (!array_key_exists($key, $this->values)) return false;
        unset($this->values[$key]);
        return true;
    }

    public function clear(): void {
        $this->values = [];
    }

    public function forEach(callable $fn): void {
        foreach (array_values($this->values) as $value) $fn($value, $value, $this);
    }

    public function count(): int {
        return count($this->values);
    }

    public function getIterator(): \Traversable {
        return new \ArrayIterator(array_values($this->values));
    }

    #[\ReturnTypeWillChange]
    public function jsonSerialize(): mixed {
        return array_values($this->values);
    }
}

function tracked_array(mixed ...$values): array {
    return $values;
}

function tracked_object(mixed $value = null): PhpObject {
    return new PhpObject(to_array($value));
}

function tracked_map(mixed $iterable = null): PhpMap {
    return new PhpMap($iterable);
}

function tracked_set(mixed $iterable = null): PhpSet {
    return new PhpSet($iterable);
}

function snapshot(mixed $value): mixed {
    if (is_array($value)) return $value;
    if ($value instanceof PhpObject) return new PhpObject($value->getArrayCopy());
    if ($value instanceof PhpMap) return new PhpMap($value->entries());
    if ($value instanceof PhpSet) return new PhpSet($value);
    return $value;
}

// ── process.env ───────────────────────────────────────────────────────────

function process(): object {
    static $process = null;
    if ($process === null) {
        $process = new \stdClass();
        $process->env = getenv();
    }
    return $process;
}

// ── Value coercion (JS semantics, best effort) ────────────────────────────

function to_str(mixed $v): string {
    if ($v === null) return 'null';
    if (is_bool($v)) return $v ? 'true' : 'false';
    if (is_string($v)) return $v;
    if (is_int($v)) return (string)$v;
    if (is_float($v)) {
        if (is_nan($v)) return 'NaN';
        if (is_infinite($v)) return $v > 0 ? 'Infinity' : '-Infinity';
        if (floor($v) === $v && abs($v) < 1e21) return (string)(int)$v;
        return (string)$v;
    }
    if ($v instanceof PhpObject) return '[object Object]';
    if (is_array($v)) {
        $parts = [];
        foreach ($v as $item) $parts[] = to_str($item);
        return implode(',', $parts);
    }
    if (is_object($v)) {
        if (method_exists($v, '__toString')) return (string)$v;
        return '[object Object]';
    }
    return (string)$v;
}

function to_num(mixed $v): float|int {
    if (is_int($v) || is_float($v)) return $v;
    if (is_bool($v)) return $v ? 1 : 0;
    if ($v === null) return 0;
    if (is_string($v)) {
        $trim = trim($v);
        if ($trim === '') return 0;
        if (!is_numeric($trim)) return NAN;
        return strpos($trim, '.') !== false || stripos($trim, 'e') !== false ? (float)$trim : (int)$trim;
    }
    return NAN;
}

function to_int(mixed $v): int {
    return (int)to_num($v);
}

function to_array(mixed $v): array {
    if (is_array($v)) return $v;
    if ($v instanceof PhpObject) return $v->getArrayCopy();
    if ($v instanceof \Traversable) return iterator_to_array($v);
    if ($v === null) return [];
    if (is_string($v)) return $v === '' ? [] : str_split($v);
    return [$v];
}

/**
 * Stand-in for browser globals inside compiled PHP. Nested closures
 * (event handlers, callbacks) never run during SSR, so 'window' and
 * friends compile to this call; if the server ever does execute one, the
 * developer gets a descriptive error instead of an opaque fatal.
 */
/**
 * No-op stand-ins for browser timers in compiled PHP. Timer callbacks are
 * client behavior and never fire during SSR; returning 0 keeps timer-id
 * plumbing (const t = setTimeout(...); clearTimeout(t)) valid.
 */
function browser_timer(mixed $callback = null, mixed $ms = null): int { return 0; }
function browser_timer_clear(mixed $id = null): int { return 0; }

// ── Client-side router hooks (server-side stubs) ─────────────────────────
// These hooks read reactive router state / navigate — client behavior. During
// SSR the value hooks (pathname/params/search) return the CURRENT request's
// values so server-rendered HTML matches what the client will hydrate; the
// navigation/loading actions are no-ops because there is nothing to navigate
// to on the server. The client runtime supplies the real reactive
// implementations after hydration. Without these, a component that calls any
// of them compiled to an undefined variable-function call that references the
// hook name directly (e.g. $usePathname(...)) and fataled the whole route
// during PHP SSR.
function vesk_current_request(): ?object { return $GLOBALS['__vesk_request'] ?? null; }

function vesk_usePathname(): string {
    $req = vesk_current_request();
    $parts = parse_url((string)($req->url ?? ''));
    $path = is_array($parts) ? (string)($parts['path'] ?? '') : '';
    return $path !== '' ? $path : '/';
}

function vesk_useParams(): array {
    $req = vesk_current_request();
    return is_array($req->params ?? null) ? $req->params : [];
}

function vesk_useSearchParams(): array {
    $req = vesk_current_request();
    $query = is_array($req->query ?? null) ? $req->query : [];
    // Mirrors the client tuple shape [URLSearchParams, setter]; the setter is
    // a no-op on the server (navigation is client behavior).
    return [$query, static function (mixed $next = null): void {}];
}

function vesk_useNavigate(): callable {
    return static function (mixed $to = null, mixed $opts = null): void {};
}

function vesk_useRouter(): object {
    return (object) [
        'pathname' => vesk_usePathname(),
        'params' => vesk_useParams(),
        'search' => '',
        'isLoading' => false,
        'progress' => 0,
        'error' => false,
        'route' => null,
        'canGoBack' => false,
    ];
}

function vesk_useLoadingIndicator(mixed $options = null): void {}

function browser_missing(string $name): never {
    throw new \RuntimeException('Vesk: ' . $name . ' is not available in the PHP runtime — browser-only code executed on the server. Keep it inside an event handler that never runs during SSR, or move it into a client island / {#client} block.');
}

function type_of(mixed $v): string {
    if ($v === null) return 'object';
    if (is_bool($v)) return 'boolean';
    if (is_int($v) || is_float($v)) return 'number';
    if (is_string($v)) return 'string';
    if ($v instanceof \Closure) return 'function';
    return 'object';
}

/** JS truthiness (arrays and objects are always truthy, unlike PHP). */
function truthy(mixed $v): bool {
    if ($v === null) return false;
    if (is_bool($v)) return $v;
    if (is_int($v) || is_float($v)) return $v != 0 && !is_nan((float)$v);
    if (is_string($v)) return $v !== '';
    return true;
}

function or_value(mixed $a, mixed $b): mixed {
    return truthy($a) ? $a : $b;
}

function and_value(mixed $a, mixed $b): mixed {
    return truthy($a) ? $b : $a;
}

function len(mixed $v): int {
    if (is_string($v)) return function_exists('mb_strlen') ? mb_strlen($v) : strlen($v);
    if (is_array($v)) return count($v);
    if ($v instanceof \Countable) return count($v);
    return 0;
}

function add(mixed $a, mixed $b): mixed {
    if (is_string($a) || is_string($b)) return to_str($a) . to_str($b);
    if (is_array($a) || is_array($b) || $a instanceof PhpObject || $b instanceof PhpObject) {
        return to_str($a) . to_str($b);
    }
    return to_num($a) + to_num($b);
}

function sign(mixed $n): int|float {
    $v = to_num($n);
    if ($v > 0) return 1;
    if ($v < 0) return -1;
    return $v;
}

function random(): float {
    return mt_rand() / mt_getrandmax();
}

function now_ms(): int {
    return (int)floor(microtime(true) * 1000);
}

function date_from_ms(mixed $ms): \DateTimeImmutable {
    $value = (int)to_num($ms);
    $seconds = intdiv($value, 1000);
    $millis = $value % 1000;
    if ($millis < 0) { $millis += 1000; $seconds -= 1; }
    $dt = \DateTimeImmutable::createFromFormat('U.u', sprintf('%d.%06d', $seconds, $millis * 1000));
    if ($dt === false) throw new \RuntimeException('Invalid Date value');
    return $dt->setTimezone(new \DateTimeZone('UTC'));
}

function date_to_dt(mixed $value): \DateTimeImmutable {
    if ($value instanceof \DateTimeImmutable) return $value;
    if ($value instanceof \DateTimeInterface) return \DateTimeImmutable::createFromInterface($value);
    if (is_int($value) || is_float($value)) return date_from_ms($value);
    if (is_string($value) && $value !== '') {
        try { return new \DateTimeImmutable($value, new \DateTimeZone('UTC')); }
        catch (\Throwable $e) { return date_from_ms(now_ms()); }
    }
    return date_from_ms(now_ms());
}

function date_toISOString(mixed $value): string {
    return date_to_dt($value)->format('Y-m-d\TH:i:s.v\Z');
}

function date_toJSON(mixed $value): string {
    return date_toISOString($value);
}

function date_getTime(mixed $value): int {
    $dt = date_to_dt($value);
    return (int)$dt->format('U') * 1000 + (int)$dt->format('v');
}

function date_valueOf(mixed $value): int {
    return date_getTime($value);
}

function date_getFullYear(mixed $value): int { return (int)date_to_dt($value)->format('Y'); }
function date_getUTCFullYear(mixed $value): int { return (int)date_to_dt($value)->format('Y'); }
function date_getMonth(mixed $value): int { return (int)date_to_dt($value)->format('n') - 1; }
function date_getUTCMonth(mixed $value): int { return (int)date_to_dt($value)->format('n') - 1; }
function date_getDate(mixed $value): int { return (int)date_to_dt($value)->format('j'); }
function date_getUTCDate(mixed $value): int { return (int)date_to_dt($value)->format('j'); }
function date_getDay(mixed $value): int { return (int)date_to_dt($value)->format('w'); }
function date_getUTCDay(mixed $value): int { return (int)date_to_dt($value)->format('w'); }
function date_getHours(mixed $value): int { return (int)date_to_dt($value)->format('G'); }
function date_getUTCHours(mixed $value): int { return (int)date_to_dt($value)->format('G'); }
function date_getMinutes(mixed $value): int { return (int)date_to_dt($value)->format('i'); }
function date_getUTCMinutes(mixed $value): int { return (int)date_to_dt($value)->format('i'); }
function date_getSeconds(mixed $value): int { return (int)date_to_dt($value)->format('s'); }
function date_getUTCSeconds(mixed $value): int { return (int)date_to_dt($value)->format('s'); }
function date_getMilliseconds(mixed $value): int { return (int)date_to_dt($value)->format('v'); }
function date_getUTCMilliseconds(mixed $value): int { return (int)date_to_dt($value)->format('v'); }

final class FetchHeaders {
    private array $values;
    public function __construct(array $values) {
        $this->values = [];
        foreach ($values as $name => $value) $this->values[strtolower((string)$name)] = (string)$value;
    }
    public function get(mixed $name): ?string {
        $key = strtolower(to_str($name));
        return array_key_exists($key, $this->values) ? $this->values[$key] : null;
    }
    public function has(mixed $name): bool {
        return array_key_exists(strtolower(to_str($name)), $this->values);
    }
    public function entries(): array {
        return $this->values;
    }
}

final class FetchResponse {
    public int $status;
    public bool $ok;
    public FetchHeaders $headers;
    public string $url;
    private string $body;
    public function __construct(int $status, string $body, array $headers, string $url) {
        $this->status = $status;
        $this->ok = $status >= 200 && $status < 300;
        $this->body = $body;
        $this->headers = new FetchHeaders($headers);
        $this->url = $url;
    }
    public function text(): string { return $this->body; }
    public function json(): mixed { return json_decode_value($this->body); }
    public function arrayBuffer(): string { return $this->body; }
}

function fetch_request(mixed $input, mixed $init = null): FetchResponse {
    $url = to_str($input);
    $options = to_array($init);
    $method = strtoupper(to_str($options['method'] ?? 'GET'));
    $headers = [];
    $rawHeaders = $options['headers'] ?? [];
    if ($rawHeaders instanceof PhpObject) $rawHeaders = $rawHeaders->getArrayCopy();
    if (is_array($rawHeaders)) {
        foreach ($rawHeaders as $name => $value) {
            if (is_int($name) && is_array($value)) {
                $headers[(string)($value[0] ?? '')] = (string)($value[1] ?? '');
            } else {
                $headers[(string)$name] = to_str($value);
            }
        }
    }
    $body = $options['body'] ?? null;
    $payload = $body === null ? null : (is_string($body) ? $body : to_str($body));
    $curl = curl_init($url);
    if ($curl === false) throw new \RuntimeException('fetch failed to initialize: ' . $url);
    $responseHeaders = [];
    $headerLines = [];
    foreach ($headers as $name => $value) $headerLines[] = $name . ': ' . $value;
    curl_setopt($curl, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($curl, CURLOPT_FOLLOWLOCATION, true);
    curl_setopt($curl, CURLOPT_CUSTOMREQUEST, $method);
    curl_setopt($curl, CURLOPT_CONNECTTIMEOUT, 15);
    curl_setopt($curl, CURLOPT_TIMEOUT, 30);
    if ($headerLines) curl_setopt($curl, CURLOPT_HTTPHEADER, $headerLines);
    if ($payload !== null) curl_setopt($curl, CURLOPT_POSTFIELDS, $payload);
    curl_setopt($curl, CURLOPT_HEADERFUNCTION, function ($handle, string $line) use (&$responseHeaders): int {
        $pos = strpos($line, ':');
        if ($pos !== false) {
            $name = strtolower(trim(substr($line, 0, $pos)));
            $value = trim(substr($line, $pos + 1));
            $responseHeaders[$name] = $value;
        }
        return strlen($line);
    });
    $text = curl_exec($curl);
    if ($text === false) {
        $error = curl_error($curl);
        curl_close($curl);
        throw new \RuntimeException('fetch failed: ' . $error . ' (' . $method . ' ' . $url . ')');
    }
    $status = (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    curl_close($curl);
    return new FetchResponse($status, (string)$text, $responseHeaders, $url);
}

function sleep_ms(mixed $ms): null {
    $value = (int)to_num($ms);
    if ($value > 0) usleep($value * 1000);
    return null;
}

function parse_int(mixed $value, mixed $radix = 10): int|float {
    $base = (int)to_num($radix);
    if ($base === 0) $base = 10;
    $s = trim(to_str($value));
    $negative = false;
    $i = 0;
    if ($i < strlen($s) && ($s[$i] === '+' || $s[$i] === '-')) {
        $negative = $s[$i] === '-';
        $i++;
    }
    $digits = '';
    while ($i < strlen($s)) {
        $c = $s[$i];
        if ($c >= '0' && $c <= '9') $d = ord($c) - 48;
        elseif ($c >= 'a' && $c <= 'z') $d = ord($c) - 87;
        elseif ($c >= 'A' && $c <= 'Z') $d = ord($c) - 55;
        else break;
        if ($d >= $base) break;
        $digits .= $c;
        $i++;
    }
    if ($digits === '') return NAN;
    $out = intval($digits, $base);
    return $negative ? -$out : $out;
}

function parse_float(mixed $value): float {
    $s = trim(to_str($value));
    $i = 0;
    $len = strlen($s);
    $out = '';
    if ($i < $len && ($s[$i] === '+' || $s[$i] === '-')) { $out .= $s[$i]; $i++; }
    $seenDot = false;
    while ($i < $len) {
        $c = $s[$i];
        if ($c >= '0' && $c <= '9') { $out .= $c; $i++; continue; }
        if ($c === '.' && !$seenDot) { $seenDot = true; $out .= $c; $i++; continue; }
        if ($c === 'e' || $c === 'E') { $out .= $c; $i++; if ($i < $len && ($s[$i] === '+' || $s[$i] === '-')) { $out .= $s[$i]; $i++; } continue; }
        break;
    }
    if ($out === '' || $out === '+' || $out === '-' || $out === '.') return NAN;
    return (float)$out;
}

// ── Property access ───────────────────────────────────────────────────────

function prop(mixed $obj, mixed $key): mixed {
    if ($key === 'size' && !($obj instanceof PhpObject) && $obj instanceof \Countable) return count($obj);
    if ($obj instanceof PhpObject) $obj = $obj->getArrayCopy();
    if (is_array($obj)) {
        return array_key_exists($key, $obj) ? $obj[$key] : null;
    }
    if (is_string($obj)) {
        $idx = is_int($key) ? $key : (is_numeric($key) ? (int)$key : null);
        if ($idx === null) return null;
        if ($idx < 0) $idx += strlen($obj);
        return $idx >= 0 && $idx < strlen($obj) ? $obj[$idx] : null;
    }
    if (is_object($obj)) {
        $name = (string)$key;
        if (property_exists($obj, $name)) return $obj->$name;
        if (isset($obj->$name)) return $obj->$name;
        if ($obj instanceof \ArrayAccess && $obj->offsetExists($name)) return $obj->offsetGet($name);
        try { return $obj->$name; } catch (\Throwable $e) { return null; }
    }
    return null;
}

/**
 * SSR-only useFetch: resolves through the framework's in-process API dispatcher
 * so page data fetches never loop back into the PHP web server. Throws
 * HttpError for non-2xx responses, matching @vesk/runtime on the Node target.
 */
/**
 * Per-request SSR data store. useFetch records resolved values keyed by
 * resource key; ssr_document embeds the store as globalThis.__vsk_ssr_data
 * so client resources settle from the payload on hydration instead of
 * refetching (parity with Node's setSsrData / resolveSsrResources handoff).
 * The compiled page render closure resets the store per request.
 */
function ssr_set_data(string $key, mixed $value): void {
    if (!isset($GLOBALS['__vesk_ssr_data_store']) || !is_array($GLOBALS['__vesk_ssr_data_store'])) {
        $GLOBALS['__vesk_ssr_data_store'] = [];
    }
    $GLOBALS['__vesk_ssr_data_store'][$key] = $value;
}

/** The hydration data script, or '' when no useFetch resolved this request. */
function ssr_data_script(): string {
    $store = $GLOBALS['__vesk_ssr_data_store'] ?? [];
    if (!is_array($store) || count($store) === 0) return '';
    $json = json_encode_value($store);
    // safeJsonForScript parity: escape '<' (script-context breakout) and the
    // JS-invalid line separators (JSON_FLAGS keeps UNESCAPED_UNICODE on).
    $safe = str_replace('<', '\\u003c', $json);
    $safe = str_replace(["\u{2028}", "\u{2029}"], ['\\u2028', '\\u2029'], $safe);
    return '<script>globalThis.__vsk_ssr_data = ' . $safe . ';</script>';
}

function useFetch(mixed $url, mixed $options = []): mixed {
    $fetcher = $GLOBALS['__vesk_ssr_internal_fetch'] ?? null;
    if (!is_callable($fetcher)) {
        throw new \RuntimeException('useFetch is unavailable during PHP SSR');
    }
    // Compiled pages pass options as a PhpObject; the internal fetcher expects
    // an array. Normalize once so both shapes work.
    if ($options instanceof PhpObject) $options = $options->getArrayCopy();
    elseif (is_object($options)) $options = (array) $options;
    if (!is_array($options)) $options = [];
    $result = $fetcher((string)$url, $options);
    if (!is_array($result)) {
        throw new \RuntimeException('PHP SSR useFetch returned an invalid response');
    }
    $status = (int)($result['status'] ?? 0);
    if ($status >= 400) {
        throw new HttpError($status, (string)($result['statusText'] ?? ''));
    }
    $body = (string)($result['body'] ?? '');
    $contentType = strtolower((string)($result['contentType'] ?? ''));
    $mode = (string)($options['as'] ?? 'json');
    $value = null;
    if ($mode === 'text' || str_starts_with($contentType, 'text/plain')) {
        $value = $body;
    } elseif ($body !== '') {
        try {
            $value = json_decode_value($body);
        } catch (\Throwable $e) {
            throw new \RuntimeException('PHP SSR useFetch could not decode JSON: ' . $e->getMessage());
        }
    }
    // 'into: cell' writes the resolved value into the TrackDecl cell so the
    // value binding sees it (Node parity — previously the option was ignored
    // and pages silently rendered their fallbacks).
    $into = $options['into'] ?? null;
    if ($into instanceof VeskSsrCell) $into->set($value);
    // Record the resolved value for the hydration handoff (parity with Node's
    // setSsrData): ssr_document embeds the store as globalThis.__vsk_ssr_data
    // and client resources with the same key settle from the payload instead
    // of refetching. Key matches the client resourceKey: options.key ?? url.
    $resourceKey = (isset($options['key']) && $options['key'] !== '') ? (string)$options['key'] : (string)$url;
    ssr_set_data($resourceKey, $value);
    return $value;
}

function has_key(mixed $obj, mixed $key): bool {
    if ($obj instanceof PhpObject) return $obj->offsetExists($key);
    if (is_array($obj)) return array_key_exists($key, $obj);
    if (is_object($obj)) return property_exists($obj, (string)$key) || isset($obj->{(string)$key});
    return false;
}

function clone_value(mixed $v): mixed {
    if (is_array($v)) {
        $out = [];
        foreach ($v as $k => $item) $out[$k] = clone_value($item);
        return $out;
    }
    if ($v instanceof PhpObject) return new PhpObject(array_map('Vesk\\Rt\\clone_value', $v->getArrayCopy()));
    if (is_object($v)) {
        try { return unserialize(serialize($v)); } catch (\Throwable $e) { return $v; }
    }
    return $v;
}

// ── JSON ──────────────────────────────────────────────────────────────────

const JSON_FLAGS = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE;

function json_normalize(mixed $v): mixed {
    if ($v instanceof \DateTimeInterface) return $v->format('Y-m-d\TH:i:s.v\Z');
    if ($v instanceof PhpObject) $v = $v->getArrayCopy();
    if (is_array($v)) {
        $out = [];
        foreach ($v as $key => $item) $out[$key] = json_normalize($item);
        return $out;
    }
    if (is_object($v)) {
        $out = [];
        foreach (get_object_vars($v) as $key => $item) $out[$key] = json_normalize($item);
        return $out;
    }
    return $v;
}

function json_encode_value(mixed $v): string {
    if ($v === null) return 'null';
    $encoded = json_encode(json_normalize($v), JSON_FLAGS);
    return $encoded === false ? 'null' : $encoded;
}

function wrap_json(mixed $v): mixed {
    if (is_array($v)) {
        if (array_is_list($v)) {
            $out = [];
            foreach ($v as $item) $out[] = wrap_json($item);
            return $out;
        }
        $out = [];
        foreach ($v as $k => $item) $out[$k] = wrap_json($item);
        return new PhpObject($out);
    }
    return $v;
}

function json_decode_value(mixed $s): mixed {
    if (!is_string($s) || $s === '') return null;
    $decoded = json_decode($s, true);
    if ($decoded === null && strtolower(trim($s)) !== 'null') return null;
    return wrap_json($decoded);
}

// ── Objects & arrays ──────────────────────────────────────────────────────

function object_merge(mixed ...$objects): array {
    $out = [];
    foreach ($objects as $obj) {
        foreach (to_array($obj) as $k => $v) $out[$k] = $v;
    }
    return $out;
}

function object_assign(mixed $target, mixed ...$sources): array {
    $out = to_array($target);
    foreach ($sources as $src) {
        foreach (to_array($src) as $k => $v) $out[$k] = $v;
    }
    return $out;
}

function object_entries(mixed $obj): array {
    $out = [];
    foreach (to_array($obj) as $k => $v) $out[] = [$k, $v];
    return $out;
}

function object_from_entries(mixed $iterable): array {
    if ($iterable instanceof HeaderMap) return $iterable->data;
    $out = [];
    foreach (to_array($iterable) as $pair) {
        $pairArr = to_array($pair);
        if (count($pairArr) < 2) continue;
        $values = array_values($pairArr);
        $out[(string)$values[0]] = $values[1];
    }
    return $out;
}

function object_rest(mixed $source, array $keys): array {
    $out = to_array($source);
    foreach ($keys as $key) unset($out[$key]);
    return $out;
}

function array_from(mixed $v): array {
    return to_array($v);
}

function array_concat(mixed ...$arrays): array {
    $out = [];
    foreach ($arrays as $arr) {
        foreach (to_array($arr) as $v) $out[] = $v;
    }
    return $out;
}

function iter(mixed $v): array {
    return to_array($v);
}

function for_in_values(mixed $v): array {
    if ($v instanceof PhpObject) return array_keys($v->getArrayCopy());
    if (is_array($v)) return array_is_list($v) ? $v : array_keys($v);
    return to_array($v);
}

function for_each_value(mixed $arr, ?callable $cb): void {
    if ($cb === null) return;
    $i = 0;
    foreach (to_array($arr) as $v) { $cb($v, $i, $arr); $i++; }
}

function some(mixed $arr, ?callable $cb): bool {
    if ($cb === null) return false;
    $i = 0;
    foreach (to_array($arr) as $v) {
        if ($cb($v, $i, $arr)) return true;
        $i++;
    }
    return false;
}

function every(mixed $arr, ?callable $cb): bool {
    if ($cb === null) return true;
    $i = 0;
    foreach (to_array($arr) as $v) {
        if (!$cb($v, $i, $arr)) return false;
        $i++;
    }
    return true;
}

function find_value(mixed $arr, ?callable $cb): mixed {
    if ($cb === null) return null;
    $i = 0;
    foreach (to_array($arr) as $v) {
        if ($cb($v, $i, $arr)) return $v;
        $i++;
    }
    return null;
}

function find_index(mixed $arr, ?callable $cb): int {
    if ($cb === null) return -1;
    $i = 0;
    foreach (to_array($arr) as $v) {
        if ($cb($v, $i, $arr)) return $i;
        $i++;
    }
    return -1;
}

function sort_values(mixed $arr, ?callable $cb = null): array {
    $out = array_values(to_array($arr));
    if ($cb === null) {
        usort($out, static function ($a, $b) { return strcmp(to_str($a), to_str($b)); });
    } else {
        usort($out, $cb);
    }
    return $out;
}

// ── Strings ───────────────────────────────────────────────────────────────

function slice(mixed $value, mixed $start, mixed $end = null): mixed {
    $isString = is_string($value);
    $arr = $isString ? str_split($value) : array_values(to_array($value));
    $len = count($arr);
    $s = (int)to_num($start);
    if ($s < 0) $s = max(0, $len + $s);
    if ($s > $len) $s = $len;
    $e = $end === null ? $len : (int)to_num($end);
    if ($e < 0) $e = max(0, $len + $e);
    if ($e > $len) $e = $len;
    if ($e < $s) $e = $s;
    $out = array_slice($arr, $s, $e - $s);
    return $isString ? implode('', $out) : $out;
}

function starts_with(mixed $haystack, mixed $needle): bool {
    $h = to_str($haystack);
    $n = to_str($needle);
    return $n === '' || strncmp($h, $n, strlen($n)) === 0;
}

function ends_with(mixed $haystack, mixed $needle): bool {
    $h = to_str($haystack);
    $n = to_str($needle);
    if ($n === '') return true;
    return substr($h, -strlen($n)) === $n;
}

function contains(mixed $haystack, mixed $needle): bool {
    if (is_array($haystack) || $haystack instanceof PhpObject) {
        foreach (to_array($haystack) as $v) {
            if ($v === $needle) return true;
        }
        return false;
    }
    return strpos(to_str($haystack), to_str($needle)) !== false;
}

function index_of(mixed $haystack, mixed $needle): int {
    if (is_array($haystack) || $haystack instanceof PhpObject) {
        $i = 0;
        foreach (to_array($haystack) as $v) {
            if ($v === $needle) return $i;
            $i++;
        }
        return -1;
    }
    $pos = strpos(to_str($haystack), to_str($needle));
    return $pos === false ? -1 : $pos;
}

function replace_first(mixed $subject, mixed $search, mixed $replacement): string {
    $s = to_str($subject);
    $find = to_str($search);
    if ($find === '') return $s;
    $pos = strpos($s, $find);
    if ($pos === false) return $s;
    return substr($s, 0, $pos) . to_str($replacement) . substr($s, $pos + strlen($find));
}

function char_at(mixed $value, mixed $index): string {
    $s = to_str($value);
    $i = (int)to_num($index);
    if ($i < 0) $i += strlen($s);
    return $i >= 0 && $i < strlen($s) ? $s[$i] : '';
}

function char_code_at(mixed $value, mixed $index): int|float {
    $c = char_at($value, $index);
    if ($c === '') return NAN;
    return function_exists('mb_ord') ? mb_ord($c, 'UTF-8') : ord($c);
}

function pad_start(mixed $value, mixed $length, mixed $pad = ' '): string {
    return str_pad(to_str($value), (int)to_num($length), to_str($pad), STR_PAD_LEFT);
}

function pad_end(mixed $value, mixed $length, mixed $pad = ' '): string {
    return str_pad(to_str($value), (int)to_num($length), to_str($pad), STR_PAD_RIGHT);
}

function number_toFixed(mixed $value, mixed $digits = 0): string {
    return number_format((float)to_num($value), (int)to_num($digits), '.', '');
}

function number_toPrecision(mixed $value, mixed $precision = 0): string {
    return sprintf('%.' . (int)to_num($precision) . 'g', (float)to_num($value));
}

function join_logs(array $parts): string {
    $out = [];
    foreach ($parts as $p) $out[] = to_str($p);
    return implode(' ', $out);
}

function export_config(mixed $config): array {
    return to_array($config);
}

// ── URL ───────────────────────────────────────────────────────────────────

final class Url {
    public string $href;
    public string $protocol;
    public string $host;
    public string $hostname;
    public string $pathname;
    public string $search;
    public string $origin;
    private array $query;

    public function __construct(string $url) {
        $this->href = $url;
        $parts = parse_url($url);
        if ($parts === false) $parts = [];
        $this->protocol = isset($parts['scheme']) ? $parts['scheme'] . ':' : '';
        $this->host = $parts['host'] ?? '';
        $this->hostname = $parts['host'] ?? '';
        $this->pathname = $parts['path'] ?? '/';
        $this->search = isset($parts['query']) ? '?' . $parts['query'] : '';
        $this->origin = $this->protocol !== '' && $this->host !== '' ? $this->protocol . '//' . $this->host : '';
        $this->query = [];
        if (isset($parts['query'])) {
            parse_str($parts['query'], $query);
            foreach ($query as $k => $v) $this->query[(string)$k] = is_array($v) ? $v[0] ?? null : $v;
        }
    }

    public function getQuery(string $name): ?string {
        return array_key_exists($name, $this->query) && $this->query[$name] !== null ? (string)$this->query[$name] : null;
    }
}

// ── Header map (Map<string,string>-like) ──────────────────────────────────

final class HeaderMap implements \ArrayAccess, \IteratorAggregate, \Countable {
    public array $data;

    public function __construct(array $data = []) {
        $this->data = [];
        foreach ($data as $key => $value) $this->data[strtolower((string)$key)] = is_array($value) ? (string)($value[0] ?? '') : (string)$value;
    }

    public function get(mixed $name): ?string {
        $key = strtolower((string)$name);
        return array_key_exists($key, $this->data) ? $this->data[$key] : null;
    }

    public function set(mixed $name, mixed $value): self {
        $this->data[strtolower((string)$name)] = (string)$value;
        return $this;
    }

    public function has(mixed $name): bool {
        return array_key_exists(strtolower((string)$name), $this->data);
    }

    public function __get(string $name): mixed {
        if ($name === 'size') return count($this->data);
        return $this->get($name);
    }

    public function offsetExists(mixed $offset): bool { return $this->has($offset); }
    public function offsetGet(mixed $offset): mixed { return $this->get($offset); }
    public function offsetSet(mixed $offset, mixed $value): void { if ($offset !== null) $this->set($offset, $value); }
    public function offsetUnset(mixed $offset): void { unset($this->data[strtolower((string)$offset)]); }
    public function getIterator(): \Traversable { return new \ArrayIterator($this->data); }
    public function count(): int { return count($this->data); }
}

function header_get(mixed $headers, mixed $name): ?string {
    if ($headers instanceof HeaderMap) return $headers->get($name);
    if (is_array($headers)) {
        $key = strtolower((string)$name);
        foreach ($headers as $k => $v) {
            if (strtolower((string)$k) === $key) return is_array($v) ? (string)($v[0] ?? '') : (string)$v;
        }
        return null;
    }
    return null;
}

function form_add_value(array &$out, string $name, mixed $value, bool $forceArray = false): void {
    if ($forceArray) {
        if (!array_key_exists($name, $out) || !is_array($out[$name])) $out[$name] = [];
        $out[$name][] = $value;
        return;
    }
    if (!array_key_exists($name, $out)) { $out[$name] = $value; return; }
    if (!is_array($out[$name])) $out[$name] = [$out[$name]];
    $out[$name][] = $value;
}

function parse_form_pairs(string $raw): array {
    $out = [];
    foreach (explode('&', $raw) as $piece) {
        if ($piece === '') continue;
        $eq = strpos($piece, '=');
        $rawName = $eq === false ? $piece : substr($piece, 0, $eq);
        $rawValue = $eq === false ? '' : substr($piece, $eq + 1);
        $name = urldecode($rawName);
        $forceArray = str_ends_with($name, '[]');
        if ($forceArray) $name = substr($name, 0, -2);
        form_add_value($out, $name, urldecode($rawValue), $forceArray);
    }
    return $out;
}

function parse_multipart_body(string $contentType, string $raw): array {
    $fields = [];
    $files = [];
    $marker = strpos($contentType, 'boundary=');
    if ($marker === false) return [$fields, $files];
    $boundary = trim(substr($contentType, $marker + 9));
    $semi = strpos($boundary, ';');
    if ($semi !== false) $boundary = substr($boundary, 0, $semi);
    $boundary = trim($boundary, " \t\"'");
    if ($boundary === '') return [$fields, $files];
    foreach (explode('--' . $boundary, $raw) as $part) {
        $headerEnd = strpos($part, "\r\n\r\n");
        if ($headerEnd === false) continue;
        $headers = substr($part, 0, $headerEnd);
        if (stripos($headers, 'content-disposition') === false) continue;
        if (!preg_match('/name="([^"]*)"/i', $headers, $nameMatch)) continue;
        $name = $nameMatch[1];
        $value = substr($part, $headerEnd + 4);
        if (str_ends_with($value, "\r\n")) $value = substr($value, 0, -2);
        $filename = null;
        if (preg_match('/filename="([^"]*)"/i', $headers, $fileMatch)) $filename = $fileMatch[1];
        if ($filename !== null) {
            $type = 'application/octet-stream';
            if (preg_match('/content-type:\s*([^\r\n]+)/i', $headers, $typeMatch)) $type = trim($typeMatch[1]);
            $tmp = tempnam(sys_get_temp_dir(), 'vesk_upload_');
            if ($tmp === false) continue;
            file_put_contents($tmp, $value);
            $file = new VeskFile($filename, $type, strlen($value), $tmp);
            if (array_key_exists($name, $files)) {
                if (!is_array($files[$name])) $files[$name] = [$files[$name]];
                $files[$name][] = $file;
            } else {
                $files[$name] = $file;
            }
            continue;
        }
        form_add_value($fields, $name, $value);
    }
    return [$fields, $files];
}

// ── Request ───────────────────────────────────────────────────────────────

final class VeskRequest {
    public string $method;
    public string $url;
    public string $ip;
    public string $protocol;
    public string $hostname;
    public array $query;
    public array $params;
    public array $headers;
    public array $cookies;
    public array $locals;
    public ?string $previousRoute = null;
    public array $previousRouteInfo = ['route' => null, 'source' => null, 'headers' => []];

    private string $rawBody;
    private bool $bodyLoaded = false;
    private mixed $parsedJson = null;
    private bool $jsonParsed = false;
    private ?array $formCache = null;
    private ?array $fileCache = null;

    public function __construct(array $data = []) {
        $this->method = strtoupper((string)($data['method'] ?? 'GET'));
        $this->url = (string)($data['url'] ?? '');
        $this->ip = (string)($data['ip'] ?? '');
        $this->protocol = (string)($data['protocol'] ?? 'http');
        $this->hostname = (string)($data['hostname'] ?? '');
        $this->query = is_array($data['query'] ?? null) ? $data['query'] : [];
        $this->params = is_array($data['params'] ?? null) ? $data['params'] : [];
        $this->headers = is_array($data['headers'] ?? null) ? $data['headers'] : [];
        $this->cookies = is_array($data['cookies'] ?? null) ? $data['cookies'] : [];
        $this->locals = is_array($data['locals'] ?? null) ? $data['locals'] : [];
        $this->rawBody = (string)($data['body'] ?? '');
        $this->bodyLoaded = true;
    }

    public static function fromGlobals(array $params = [], array $locals = []): self {
        $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
        $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
        $scheme = $https ? 'https' : 'http';
        $host = (string)($_SERVER['HTTP_HOST'] ?? $_SERVER['SERVER_NAME'] ?? 'localhost');
        $uri = (string)($_SERVER['REQUEST_URI'] ?? '/');
        $headers = [];
        foreach ($_SERVER as $key => $value) {
            if (strncmp((string)$key, 'HTTP_', 5) === 0) {
                $name = strtolower(str_replace('_', '-', substr((string)$key, 5)));
                $headers[$name] = (string)$value;
            }
        }
        if (isset($_SERVER['CONTENT_TYPE'])) $headers['content-type'] = (string)$_SERVER['CONTENT_TYPE'];
        if (isset($_SERVER['CONTENT_LENGTH'])) $headers['content-length'] = (string)$_SERVER['CONTENT_LENGTH'];
        $body = file_get_contents('php://input');
        return new self([
            'method' => $method,
            'url' => $scheme . '://' . $host . $uri,
            'ip' => (string)($_SERVER['REMOTE_ADDR'] ?? ''),
            'protocol' => $scheme,
            'hostname' => (string)($_SERVER['SERVER_NAME'] ?? $host),
            'query' => $_GET,
            'params' => $params,
            'headers' => $headers,
            'cookies' => $_COOKIE,
            'locals' => $locals,
            'body' => is_string($body) ? $body : '',
        ]);
    }

    public function header(string $name): ?string {
        $key = strtolower($name);
        if (!array_key_exists($key, $this->headers)) return null;
        $value = $this->headers[$key];
        return is_array($value) ? (string)($value[0] ?? '') : (string)$value;
    }

    public function cookie(string $name): ?string {
        return array_key_exists($name, $this->cookies) ? (string)$this->cookies[$name] : null;
    }

    /** Locals accessors (mirrors Node VeskRequest.get/set). */
    public function set(mixed $key, mixed $value): mixed {
        $this->locals[(string)$key] = $value;
        return $value;
    }

    public function get(mixed $key): mixed {
        return array_key_exists((string)$key, $this->locals) ? $this->locals[(string)$key] : null;
    }

    public function text(): string {
        return $this->rawBody;
    }

    public function json(): mixed {
        if ($this->jsonParsed) return $this->parsedJson;
        $this->jsonParsed = true;
        $decoded = json_decode($this->rawBody, true);
        $this->parsedJson = json_last_error() === JSON_ERROR_NONE ? wrap_json($decoded) : null;
        return $this->parsedJson;
    }

    public function form(): array {
        if ($this->formCache !== null) return $this->formCache;
        $contentType = strtolower((string)$this->header('content-type'));
        if (strpos($contentType, 'application/x-www-form-urlencoded') !== false) {
            return $this->formCache = parse_form_pairs($this->rawBody);
        }
        if (strpos($contentType, 'application/json') !== false) {
            return $this->formCache = to_array($this->json());
        }
        if (strpos($contentType, 'multipart/form-data') !== false) {
            if ($this->rawBody !== '') {
                [$fields, $files] = parse_multipart_body((string)$this->header('content-type'), $this->rawBody);
                $this->fileCache = $files;
                return $this->formCache = $fields;
            }
            return $this->formCache = $_POST;
        }
        $out = [];
        foreach ($_POST as $k => $v) $out[$k] = $v;
        return $this->formCache = $out;
    }

    /** Uploaded files keyed by field name; repeated names become arrays. */
    public function uploadedFiles(): array {
        if ($this->fileCache !== null) return $this->fileCache;
        $contentType = strtolower((string)$this->header('content-type'));
        if (strpos($contentType, 'multipart/form-data') !== false && $this->rawBody !== '') {
            $this->form();
            if ($this->fileCache !== null) return $this->fileCache;
        }
        $out = [];
        foreach ($_FILES as $key => $file) {
            if (!is_array($file) || !array_key_exists('name', $file)) continue;
            if (is_array($file['name'])) {
                $list = [];
                foreach ($file['name'] as $i => $name) {
                    if ((int)($file['error'][$i] ?? 0) === UPLOAD_ERR_NO_FILE) continue;
                    $list[] = new VeskFile((string)$name, (string)($file['type'][$i] ?? ''), (int)($file['size'][$i] ?? 0), (string)($file['tmp_name'][$i] ?? ''));
                }
                $out[$key] = $list;
            } else {
                if ((int)($file['error'] ?? 0) === UPLOAD_ERR_NO_FILE) continue;
                $out[$key] = new VeskFile((string)$file['name'], (string)($file['type'] ?? ''), (int)($file['size'] ?? 0), (string)($file['tmp_name'] ?? ''));
            }
        }
        return $this->fileCache = $out;
    }

    public function getBody(): mixed {
        $contentType = strtolower((string)$this->header('content-type'));
        if (strpos($contentType, 'application/json') !== false) {
            if (trim($this->rawBody) === '') return null;
            $decoded = json_decode($this->rawBody, true);
            if (json_last_error() !== JSON_ERROR_NONE) {
                return VeskResponse::json(['error' => 'Invalid JSON body'], ['status' => 400]);
            }
            return wrap_json($decoded);
        }
        if ($this->rawBody !== '') return $this->form();
        return $this->form();
    }

    public function formDataAs(): array {
        $out = $this->form();
        foreach ($this->uploadedFiles() as $key => $file) {
            $out[$key] = $file;
        }
        return $out;
    }

    public function file(string $name, mixed $opts = []): mixed {
        $opts = to_array($opts);
        $files = $this->uploadedFiles();
        $file = $files[$name] ?? null;
        if (!($file instanceof VeskFile)) {
            if (($opts['required'] ?? true) === false) return null;
            return VeskResponse::json(['error' => 'Expected file "' . $name . '"'], ['status' => 400]);
        }
        $max = $opts['maxFileSize'] ?? null;
        if ($max !== null && $file->size > (int)$max) {
            return VeskResponse::json(['error' => 'File "' . $name . '" exceeds the size limit'], ['status' => 413]);
        }
        return $file;
    }

    public function files(string $name, mixed $opts = []): mixed {
        $opts = to_array($opts);
        $found = $this->uploadedFiles()[$name] ?? null;
        $out = [];
        if ($found instanceof VeskFile) {
            $out[] = $found;
        } elseif (is_array($found)) {
            foreach ($found as $file) if ($file instanceof VeskFile) $out[] = $file;
        }
        $maxFiles = $opts['maxFiles'] ?? null;
        if ($maxFiles !== null && count($out) > (int)$maxFiles) {
            return VeskResponse::json(['error' => 'Too many files for "' . $name . '"'], ['status' => 400]);
        }
        if (count($out) === 0 && ($opts['required'] ?? false) === true) {
            return VeskResponse::json(['error' => 'Expected file "' . $name . '"'], ['status' => 400]);
        }
        return $out;
    }
}

final class VeskFile {
    public string $name;
    public string $type;
    public int $size;
    private string $path;

    public function __construct(string $name, string $type, int $size, string $path) {
        $this->name = $name;
        $this->type = $type;
        $this->size = $size;
        $this->path = $path;
    }

    public function bytes(): string {
        if ($this->path === '' || !is_file($this->path)) return '';
        $data = file_get_contents($this->path);
        return is_string($data) ? $data : '';
    }

    public function text(): string { return $this->bytes(); }

    public function arrayBuffer(): string { return $this->bytes(); }
}

// ── Response ──────────────────────────────────────────────────────────────

class VeskResponse {
    public int $status;
    public array $headers;
    public string $body;
    public array $cookies;
    private array $securityHeaders;
    private bool $noBody;

    public function __construct(mixed $body = null, mixed $init = []) {
        $init = to_array($init);
        $this->status = isset($init['status']) ? (int)$init['status'] : 200;
        $this->headers = [];
        if (isset($init['headers']) && is_array($init['headers'])) {
            foreach ($init['headers'] as $name => $value) $this->headers[(string)$name] = (string)$value;
        }
        $this->cookies = [];
        $this->securityHeaders = [];
        $this->noBody = false;
        if ($body === null) {
            $this->body = '';
        } elseif (is_string($body)) {
            $this->body = $body;
        } else {
            $this->body = json_encode_value($body);
            if (!self::hasHeader($this->headers, 'content-type')) {
                $this->headers['Content-Type'] = 'application/json';
            }
        }
    }

    private static function hasHeader(array $headers, string $name): bool {
        foreach ($headers as $key => $_) {
            if (strcasecmp((string)$key, $name) === 0) return true;
        }
        return false;
    }

    private static function applyInit(mixed $init): array {
        $init = to_array($init);
        $headers = [];
        if (isset($init['headers']) && is_array($init['headers'])) {
            foreach ($init['headers'] as $name => $value) $headers[(string)$name] = (string)$value;
        }
        return $headers;
    }

    public static function make(mixed $body = null, mixed $init = []): self {
        $init = to_array($init);
        $headers = self::applyInit($init);
        $response = new self(null, ['status' => $init['status'] ?? 200, 'headers' => $headers]);
        if ($body === null) {
            $response->body = '';
        } elseif (is_string($body)) {
            $response->body = $body;
            if (!self::hasHeader($response->headers, 'content-type')) {
                $response->headers['Content-Type'] = 'text/plain; charset=utf-8';
            }
        } else {
            $response->body = json_encode_value($body);
            if (!self::hasHeader($response->headers, 'content-type')) {
                $response->headers['Content-Type'] = 'application/json';
            }
        }
        return $response;
    }

    public static function json(mixed $body = null, mixed $init = []): self {
        $init = to_array($init);
        $response = new self(null, ['status' => $init['status'] ?? 200, 'headers' => self::applyInit($init)]);
        $response->body = json_encode_value($body);
        if (!self::hasHeader($response->headers, 'content-type')) {
            $response->headers['Content-Type'] = 'application/json';
        }
        return $response;
    }

    public static function html(string $html = '', mixed $init = []): self {
        $init = to_array($init);
        $response = new self(null, ['status' => $init['status'] ?? 200, 'headers' => self::applyInit($init)]);
        $response->body = $html;
        if (!self::hasHeader($response->headers, 'content-type')) {
            $response->headers['Content-Type'] = 'text/html; charset=utf-8';
        }
        return $response;
    }

    public static function text(string $text = '', mixed $init = []): self {
        $init = to_array($init);
        $response = new self(null, ['status' => $init['status'] ?? 200, 'headers' => self::applyInit($init)]);
        $response->body = $text;
        if (!self::hasHeader($response->headers, 'content-type')) {
            $response->headers['Content-Type'] = 'text/plain; charset=utf-8';
        }
        return $response;
    }

    public static function redirect(string $url, int $status = 307): self {
        return new self(null, ['status' => $status, 'headers' => ['Location' => $url]]);
    }

    public static function fromValue(mixed $value): self {
        if ($value instanceof self) return $value;
        if ($value === null) return new self(null, ['status' => 200]);
        return self::json($value);
    }

    public static function fromThrowable(\Throwable $e): self {
        if ($e instanceof NotFoundException) {
            return self::json(['error' => $e->getMessage() !== '' ? $e->getMessage() : 'Not Found'], ['status' => 404]);
        }
        $debug = getenv('VESK_APP_DEBUG') === 'true';
        $payload = ['error' => $debug ? $e->getMessage() : 'Internal Server Error'];
        return self::json($payload, ['status' => 500]);
    }

    public function setStatus(int $code): self {
        $this->status = $code;
        return $this;
    }

    public function setCookie(string $name, string $value, mixed $opts = []): self {
        $opts = to_array($opts);
        $parts = [$name . '=' . rawurlencode($value)];
        if (($opts['httpOnly'] ?? true) !== false) $parts[] = 'HttpOnly';
        if (($opts['secure'] ?? true) !== false) $parts[] = 'Secure';
        $parts[] = 'SameSite=' . (string)($opts['sameSite'] ?? 'Lax');
        $parts[] = 'Path=' . (string)($opts['path'] ?? '/');
        if (array_key_exists('maxAge', $opts) && $opts['maxAge'] !== null) $parts[] = 'Max-Age=' . (int)$opts['maxAge'];
        if (!empty($opts['domain'])) $parts[] = 'Domain=' . (string)$opts['domain'];
        $this->cookies[] = implode('; ', $parts);
        return $this;
    }

    public function clearCookie(?string $name = null, mixed $opts = []): self {
        $opts = to_array($opts);
        if ($name === null || $name === '') {
            $names = [];
            foreach ($this->cookies as $header) {
                $eq = strpos($header, '=');
                $n = $eq === false ? $header : substr($header, 0, $eq);
                if ($n !== '') $names[$n] = true;
            }
            $this->cookies = [];
            foreach (array_keys($names) as $n) $this->setCookie((string)$n, '', ['maxAge' => 0]);
            return $this;
        }
        $kept = [];
        foreach ($this->cookies as $header) {
            $eq = strpos($header, '=');
            $n = $eq === false ? $header : substr($header, 0, $eq);
            if ($n !== $name) $kept[] = $header;
        }
        $this->cookies = $kept;
        return $this->setCookie($name, '', array_merge($opts, ['maxAge' => 0]));
    }

    public function redirectTo(string $url, int $status = 302): self {
        $this->status = $status;
        $this->headers['Location'] = $url;
        return $this;
    }

    public function setCsp(string|false $policy): self {
        $this->securityHeaders['Content-Security-Policy'] = $policy === false ? null : $policy;
        return $this;
    }

    public function setSecurityHeader(string $name, string|false $value): self {
        $this->securityHeaders[$name] = $value === false ? null : $value;
        return $this;
    }

    public function cache(int $ttlSeconds): self {
        $this->headers['Cache-Control'] = 'public, max-age=' . $ttlSeconds . ', s-maxage=' . $ttlSeconds;
        return $this;
    }

    public function noCache(): self {
        $this->headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, proxy-revalidate';
        $this->headers['Pragma'] = 'no-cache';
        $this->headers['Expires'] = '0';
        return $this;
    }

    public function cors(mixed $opts = []): self {
        $opts = to_array($opts);
        $this->headers['Access-Control-Allow-Origin'] = (string)($opts['origin'] ?? '*');
        if (!empty($opts['methods'])) $this->headers['Access-Control-Allow-Methods'] = (string)$opts['methods'];
        if (!empty($opts['headers'])) $this->headers['Access-Control-Allow-Headers'] = (string)$opts['headers'];
        if (($opts['credentials'] ?? true) !== false) $this->headers['Access-Control-Allow-Credentials'] = 'true';
        return $this;
    }

    public function getHeader(string $name): ?string {
        foreach ($this->headers as $key => $value) {
            if (strcasecmp((string)$key, $name) === 0) return (string)$value;
        }
        return null;
    }

    public function setHeader(string $name, mixed $value): self {
        foreach (array_keys($this->headers) as $key) {
            if (strcasecmp((string)$key, $name) === 0) unset($this->headers[$key]);
        }
        $this->headers[$name] = (string)$value;
        return $this;
    }

    public function applySecurityDefaults(array $defaults): self {
        foreach ($defaults as $name => $value) {
            if ($value === null || $value === false || $value === '') continue;
            $already = false;
            foreach ($this->headers as $key => $_) {
                if (strcasecmp((string)$key, (string)$name) === 0) { $already = true; break; }
            }
            if (!$already) foreach ($this->securityHeaders as $key => $_) {
                if (strcasecmp((string)$key, (string)$name) === 0) { $already = true; break; }
            }
            if (!$already) $this->securityHeaders[(string)$name] = (string)$value;
        }
        return $this;
    }

    public function withoutBody(): self {
        $clone = clone $this;
        $clone->body = '';
        $clone->noBody = true;
        return $clone;
    }

    public function build(): self {
        return $this;
    }

    public static function send(self $response): void {
        http_response_code($response->status);
        foreach ($response->headers as $name => $value) {
            header((string)$name . ': ' . (string)$value, true);
        }
        foreach ($response->securityHeaders as $name => $value) {
            if ($value === null) continue;
            header((string)$name . ': ' . (string)$value, true);
        }
        foreach ($response->cookies as $cookie) {
            header('Set-Cookie: ' . $cookie, false);
        }
        if ($response->noBody || $response->status === 204 || $response->status === 304) return;
        echo $response->body;
    }
}

// ── Ambient request context ───────────────────────────────────────────────

function useRequest(): ?VeskRequest {
    $req = $GLOBALS['__vesk_request'] ?? null;
    return $req instanceof VeskRequest ? $req : null;
}

function headers(): HeaderMap {
    $req = useRequest();
    return new HeaderMap($req ? $req->headers : []);
}

function useBody(): mixed {
    $req = useRequest();
    return $req ? $req->getBody() : null;
}

// ── Server context (in-memory per request + JSON-safe persistence) ────────

function server_store_file(): string {
    $dir = getenv('VESK_STORAGE_DIR');
    if (!is_string($dir) || $dir === '') $dir = dirname(__DIR__, 2) . '/storage';
    if (!is_dir($dir)) @mkdir($dir, 0775, true);
    return rtrim($dir, '/\\') . '/server-context.json';
}

function server_store_all(): array {
    $file = server_store_file();
    $disk = [];
    if (is_file($file)) {
        $raw = @file_get_contents($file);
        if (is_string($raw) && trim($raw) !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) $disk = $decoded;
        }
    }
    $mem = $GLOBALS['__vesk_server_context_mem'] ?? null;
    return is_array($mem) ? array_merge($disk, $mem) : $disk;
}

function server_store_write(array $data): void {
    $file = server_store_file();
    $tmp = $file . '.' . getmypid() . '.tmp';
    if (@file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_SLASHES)) !== false) @rename($tmp, $file);
}

function getServerContext(string $key): mixed {
    $mem = $GLOBALS['__vesk_server_context_mem'] ?? null;
    if (is_array($mem) && array_key_exists($key, $mem)) return $mem[$key];
    $all = server_store_all();
    return array_key_exists($key, $all) ? $all[$key] : null;
}

function setServerContext(string $key, mixed $value): mixed {
    if (!is_array($GLOBALS['__vesk_server_context_mem'] ?? null)) $GLOBALS['__vesk_server_context_mem'] = [];
    $GLOBALS['__vesk_server_context_mem'][$key] = $value;
    // Persist only JSON-safe values. Runtime objects (DB/ORM proxies, connections)
    // cannot survive JSON serialization and must remain in-memory only.
    $all = server_store_all();
    if (is_object($value)) {
        if (array_key_exists($key, $all)) { unset($all[$key]); server_store_write($all); }
    } else {
        $all[$key] = $value;
        server_store_write($all);
    }
    return $value;
}

// ── Signed cookies ────────────────────────────────────────────────────────

function cookie_secret(): string {
    $secret = getServerContext('cookie_secret');
    if (!is_string($secret) || $secret === '') {
        $secret = bin2hex(random_bytes(32));
        setServerContext('cookie_secret', $secret);
    }
    return $secret;
}

function signCookie(string $name, string $value, string $host = ''): string {
    $sig = hash_hmac('sha256', $name . '=' . $value, cookie_secret(), true);
    $encoded = rtrim(base64_encode($sig), '=');
    return $value . '.' . $encoded;
}

function cors(mixed $opts = []): array {
    $opts = to_array($opts);
    $headers = ['Access-Control-Allow-Origin' => (string)($opts['origin'] ?? '*')];
    if (!empty($opts['methods'])) $headers['Access-Control-Allow-Methods'] = (string)$opts['methods'];
    if (!empty($opts['headers'])) $headers['Access-Control-Allow-Headers'] = (string)$opts['headers'];
    if (($opts['credentials'] ?? true) !== false) $headers['Access-Control-Allow-Credentials'] = 'true';
    return $headers;
}

function withValidation(mixed $request, mixed $schema, mixed $opts = []): mixed {
    $req = $request instanceof VeskRequest ? $request : useRequest();
    if (!$req) return VeskResponse::json(['error' => 'Invalid request body'], ['status' => 400]);
    return $req->getBody();
}

// ── Middleware / event context ────────────────────────────────────────────

final class CookieJar implements \ArrayAccess, \IteratorAggregate {
    public array $data;

    public function __construct(array $data = []) { $this->data = $data; }

    public function get(mixed $name): ?string {
        $key = (string)$name;
        return array_key_exists($key, $this->data) ? (string)$this->data[$key] : null;
    }

    public function __get(string $name): mixed {
        return array_key_exists($name, $this->data) ? $this->data[$name] : null;
    }

    public function __set(string $name, mixed $value): void { $this->data[$name] = $value; }
    public function offsetExists(mixed $offset): bool { return array_key_exists((string)$offset, $this->data); }
    public function offsetGet(mixed $offset): mixed { return $this->get($offset); }
    public function offsetSet(mixed $offset, mixed $value): void { if ($offset !== null) $this->data[(string)$offset] = $value; }
    public function offsetUnset(mixed $offset): void { unset($this->data[(string)$offset]); }
    public function getIterator(): \Traversable { return new \ArrayIterator($this->data); }
}

final class MiddlewareContext implements \ArrayAccess {
    public array $locals;
    public HeaderMap $headers;
    public CookieJar $cookies;
    public Url $url;
    public ?VeskRequest $request;
    public string $method;
    public array $params;
    public array $pendingHeaders = [];
    public array $errors = [];
    public bool $aborted = false;
    private mixed $abortResponse = null;
    private mixed $previousRouteOverride = null;
    private array $previousInfo;

    public function __construct(VeskRequest $request, array $locals = []) {
        $this->request = $request;
        $this->method = $request->method;
        $this->params = $request->params;
        $this->locals = $locals;
        $this->headers = new HeaderMap($request->headers);
        $this->cookies = new CookieJar($request->cookies);
        $this->url = new Url($request->url);
        $this->previousInfo = ['route' => $request->previousRoute, 'source' => $request->previousRouteInfo['source'] ?? null, 'headers' => new HeaderMap()];
    }

    public function set(mixed $key, mixed $value): mixed {
        $this->locals[(string)$key] = $value;
        return $value;
    }

    public function get(mixed $key): mixed {
        return array_key_exists((string)$key, $this->locals) ? $this->locals[(string)$key] : null;
    }

    public function cookie(mixed $name): ?string {
        return $this->cookies->get($name);
    }

    public function header(mixed $name, mixed $value = null): mixed {
        $key = strtolower((string)$name);
        if (func_num_args() === 1) return $this->headers->get($key);
        if ($value === null) unset($this->pendingHeaders[$key]);
        else $this->pendingHeaders[$key] = (string)$value;
        return null;
    }

    public function abort(): void { $this->aborted = true; }
    public function isAborted(): bool { return $this->aborted; }

    public function abortWithStatus(int $status): VeskResponse {
        $this->aborted = true;
        $this->abortResponse = new VeskResponse(null, ['status' => $status]);
        return $this->abortResponse;
    }

    public function abortWithStatusJSON(int $status, mixed $body): VeskResponse {
        $this->aborted = true;
        $this->abortResponse = VeskResponse::json($body, ['status' => $status]);
        return $this->abortResponse;
    }

    public function __get(string $name): mixed {
        if ($name === 'previousRoute') return $this->previousRouteOverride !== null ? $this->previousRouteOverride : $this->previousInfo['route'];
        if ($name === 'previousRouteInfo') return $this->previousRouteOverride !== null
            ? ['route' => $this->previousRouteOverride, 'source' => 'x-vesk-previous-route', 'headers' => $this->previousInfo['headers']]
            : $this->previousInfo;
        if ($name === 'previousRouteHeaders') return $this->previousInfo['headers'];
        if ($name === 'serverLocals') return server_store_all();
        if (array_key_exists($name, $this->locals)) return $this->locals[$name];
        return null;
    }

    public function __set(string $name, mixed $value): void {
        if ($name === 'previousRoute') {
            $this->previousRouteOverride = is_string($value) ? $value : null;
            $this->header('x-vesk-previous-route', $this->previousRouteOverride);
            return;
        }
        if ($name === 'url' && $value instanceof Url) { $this->url = $value; return; }
        $this->locals[$name] = $value;
    }

    public function __isset(string $name): bool { return $this->__get($name) !== null; }
    public function offsetExists(mixed $offset): bool { return array_key_exists((string)$offset, $this->locals); }
    public function offsetGet(mixed $offset): mixed { return $this->__get((string)$offset); }
    public function offsetSet(mixed $offset, mixed $value): void { if ($offset !== null) $this->__set((string)$offset, $value); }
    public function offsetUnset(mixed $offset): void { unset($this->locals[(string)$offset]); }

    public function applyTo(VeskResponse $response): VeskResponse {
        foreach ($this->pendingHeaders as $name => $value) $response->setHeader($name, $value);
        return $response;
    }
}

final class ServerEventContext {
    public HeaderMap $headers;
    public CookieJar $cookies;
    public array $locals;
    public array $serverLocals;

    public function __construct(VeskRequest $request, array $locals = []) {
        $this->headers = new HeaderMap($request->headers);
        $this->cookies = new CookieJar($request->cookies);
        $this->locals = $locals;
        $this->serverLocals = server_store_all();
    }

    public function set(mixed $key, mixed $value): mixed {
        $this->serverLocals[(string)$key] = $value;
        $this->locals[(string)$key] = $value;
        setServerContext((string)$key, $value);
        return $value;
    }

    public function get(mixed $key): mixed {
        $value = getServerContext((string)$key);
        if ($value !== null || array_key_exists((string)$key, $GLOBALS['__vesk_server_context_mem'] ?? [])) return $value;
        return $this->locals[(string)$key] ?? null;
    }

    public function __get(string $name): mixed {
        if ($name === 'serverLocals') {
            $mem = $GLOBALS['__vesk_server_context_mem'] ?? null;
            $all = server_store_all();
            return is_array($mem) ? array_merge($all, $mem) : $all;
        }
        return $this->get($name);
    }
}

function response_from_mixed(mixed $value): ?VeskResponse {
    if ($value instanceof VeskResponse) return $value;
    if ($value === null) return null;
    return VeskResponse::fromValue($value);
}

/**
 * Execute a PHP middleware chain. Mirrors the JS executor: next($rewrite)
 * rewrites the request URL, a returned response short-circuits, and pending
 * headers are stamped onto whatever response wins.
 */
function run_middleware(array $chain, MiddlewareContext $ctx, callable $onLast): array {
    $rewriteUrl = null;
    $state = new \stdClass();
    $state->rewrite = null;
    $state->abortResponse = null;

    $run = function (int $index) use (&$run, $chain, $ctx, $onLast, &$rewriteUrl, $state): ?VeskResponse {
        if ($ctx->aborted) return $state->abortResponse;
        if ($index >= count($chain)) {
            $result = $onLast($rewriteUrl, $ctx);
            return response_from_mixed($result);
        }
        $nextCalled = false;
        $nextResult = null;
        $next = function (mixed $rewrite = null) use (&$nextCalled, &$nextResult, &$rewriteUrl, $ctx, &$run, $index, $state): ?VeskResponse {
            if ($ctx->aborted) return $state->abortResponse;
            if ($nextCalled) return null;
            $nextCalled = true;
            if (is_string($rewrite) && $rewrite !== '') {
                $rewriteUrl = $rewrite;
                $base = $ctx->url->href !== '' ? $ctx->url->href : 'http://localhost';
                try { $ctx->url = new Url((strpos($rewrite, '://') !== false ? $rewrite : $base . (str_starts_with($rewrite, '/') ? '' : '/') . $rewrite)); } catch (\Throwable $e) {}
            }
            $nextResult = $run($index + 1);
            return $nextResult;
        };
        try {
            $result = $chain[$index]($ctx, $next);
            if ($ctx->aborted) return $state->abortResponse;
            if ($result instanceof VeskResponse) return $result;
            if ($nextResult instanceof VeskResponse) return $nextResult;
            if (!$nextCalled) return $run($index + 1);
            return null;
        } catch (NotFoundException $e) {
            return VeskResponse::fromThrowable($e);
        } catch (\Throwable $e) {
            $ctx->errors[] = $e;
            return new VeskResponse(null, ['status' => 500]);
        }
    };

    $response = $run(0);
    if ($response instanceof VeskResponse) $ctx->applyTo($response);
    return ['response' => $response, 'rewriteUrl' => $rewriteUrl];
}

function run_event_handler(mixed $handler, mixed $ctx): void {
    if (is_callable($handler)) $handler($ctx);
}

// ── SSR helpers ───────────────────────────────────────────────────────────

function ssr_track(mixed $value = null): mixed { return $value; }

/**
 * Real cell for TrackDecl bindings in PHP SSR. The value binding of
 * 'let &[value, cell] = track(v)' is a live PHP reference to a VeskSsrCell's
 * $value slot, so a useFetch(..., { into: cell }) write is visible to
 * every later read of the binding within the same render pass.
 */
class VeskSsrCell {
    public mixed $value = null;
    public function __construct(mixed $v = null) { $this->value = $v; }
    public function get(): mixed { return $this->value; }
    public function set(mixed $v): void { $this->value = $v; }
}
function ssr_cell(mixed $value = null): VeskSsrCell { return new VeskSsrCell($value); }
function ssr_derived(mixed $fn = null): mixed {
    if (is_callable($fn)) return $fn();
    return $fn;
}
function ssr_untrack(mixed $fn = null): mixed {
    if (is_callable($fn)) return $fn();
    return $fn;
}
function ssr_get(mixed $cell): mixed {
    if ($cell instanceof \Closure) return $cell();
    return $cell;
}
function ssr_set(mixed $cell, mixed $value = null): mixed { return $value; }
function ssr_effect(mixed $fn = null): mixed { return null; }
function ssr_tick(mixed $value = null): mixed { return $value; }
function ssr_flush_sync(mixed $fn = null): mixed {
    if (is_callable($fn)) return $fn();
    return null;
}
function ssr_on_destroy(mixed $fn = null): mixed { return null; }
function ssr_create_context(mixed $value = null): mixed { return $value; }

final class SsrRawHtml {
    public function __construct(public string $html) {}
}

function ssr_raw(mixed $v): SsrRawHtml {
    return new SsrRawHtml($v === null ? '' : to_str($v));
}

function ssr_flat(mixed $v): string {
    if ($v === null) return '';
    if ($v instanceof SsrRawHtml) return $v->html;
    if (is_array($v)) {
        $out = '';
        foreach ($v as $item) $out .= ssr_flat($item);
        return $out;
    }
    return to_str($v);
}

function ssr_escape_text(mixed $v): string {
    return htmlspecialchars(to_str($v), ENT_COMPAT | ENT_SUBSTITUTE, 'UTF-8');
}

function ssr_text(mixed $v, bool $raw = false): string {
    if ($v === null) return '';
    if ($v instanceof SsrRawHtml) return $v->html;
    if (is_bool($v)) return $v ? 'true' : ($raw ? 'false' : '');
    $text = to_str($v);
    return $raw ? $text : ssr_escape_text($text);
}

function ssr_style_kebab(string $name): string {
    $out = '';
    $len = strlen($name);
    for ($i = 0; $i < $len; $i++) {
        $c = $name[$i];
        if ($c >= 'A' && $c <= 'Z') { $out .= '-' . strtolower($c); }
        else { $out .= $c; }
    }
    return $out;
}

function ssr_style_text(mixed $v): string {
    if (is_string($v)) return $v;
    if ($v instanceof SsrRawHtml) return $v->html;
    if (is_array($v) || $v instanceof PhpObject) {
        $out = '';
        foreach (to_array($v) as $key => $value) {
            if ($value === null || $value === false) continue;
            $out .= ssr_style_kebab((string)$key) . ':' . to_str($value) . ';';
        }
        return $out;
    }
    return to_str($v);
}

function ssr_attr(string $name, mixed $value): string {
    if ($value === null || $value === false) return '';
    $text = $name === 'style' ? ssr_style_text($value) : to_str($value);
    return ' ' . $name . '="' . ssr_escape_text($text) . '"';
}

function ssr_link_pass_through(array $props): string {
    $out = '';
    foreach ($props as $key => $value) {
        if ($value === null || $value === false) continue;
        $lower = strtolower((string)$key);
        $allowed = str_starts_with($lower, 'data-')
            || str_starts_with($lower, 'aria-')
            || $lower === 'role'
            || $lower === 'id'
            || $lower === 'title'
            || $lower === 'tabindex'
            || $lower === 'download'
            || $lower === 'hreflang'
            || $lower === 'referrerpolicy';
        if (!$allowed) continue;
        $out .= ssr_attr((string)$key, $value === true ? '' : $value);
    }
    return $out;
}

function ssr_link(array $props): string {
    $href = (string)($props['href'] ?? '#');
    $attrs = 'href="' . ssr_escape_text($href) . '"';
    if (($props['class'] ?? null) !== null) $attrs .= ssr_attr('class', $props['class']);
    if (($props['style'] ?? null) !== null) $attrs .= ssr_attr('style', $props['style']);
    if (($props['target'] ?? null) !== null) $attrs .= ssr_attr('target', $props['target']);
    if (($props['rel'] ?? null) !== null) $attrs .= ssr_attr('rel', $props['rel']);
    $attrs .= ssr_link_pass_through($props);
    return '<a ' . $attrs . '>' . ssr_flat($props['children'] ?? '') . '</a>';
}

function ssr_loading_indicator(array $props): string {
    $height = $props['height'] ?? null;
    if (is_int($height) || is_float($height)) $height = to_str($height) . 'px';
    elseif (is_string($height)) $height = trim($height) === '' ? '3px' : $height;
    else $height = '3px';
    $position = ($props['position'] ?? 'top') === 'bottom' ? 'bottom' : 'top';
    $zIndex = $props['zIndex'] ?? 999999;
    $entries = [
        'position' => 'fixed',
        $position => '0',
        'right' => '0',
        'left' => '0',
        'pointer-events' => 'none',
        'width' => 'auto',
        'height' => $height,
        'z-index' => to_str($zIndex),
        'transform-origin' => 'left',
        'transition' => 'transform 0.1s, height 0.4s, opacity 0.4s',
        'opacity' => '0',
        'transform' => 'scaleX(0%)',
    ];
    $color = $props['color'] ?? null;
    $errorColor = $props['errorColor'] ?? 'repeating-linear-gradient(to right,#f87171 0%,#ef4444 100%)';
    $bg = $color === false ? null : ($color === null ? 'repeating-linear-gradient(to right,#38bdf8 0%,#6366f1 50%,#8b5cf6 100%)' : $color);
    if ($bg !== null) $entries['background'] = $bg;
    $parts = [];
    foreach ($entries as $key => $value) $parts[] = $key . ':' . $value;
    $style = implode(';', $parts);
    $userStyle = $props['style'] ?? null;
    if ($userStyle !== null) $style .= ';' . to_str($userStyle);
    $className = $props['className'] ?? $props['class'] ?? null;
    $attrs = 'data-vesk-loading-indicator';
    if ($className !== null) $attrs .= ssr_attr('class', $className);
    return '<div ' . $attrs . ' aria-hidden="true" role="presentation" style="' . ssr_escape_text($style) . '">' . ssr_flat($props['children'] ?? '') . '</div>';
}

function ssr_component(array $props, array $registry, string $name): string {
    if (isset($registry[$name]) && is_callable($registry[$name])) {
        return ssr_flat($registry[$name]($props, $registry));
    }
    switch ($name) {
        case 'Link':
        case 'NavLink':
            return ssr_link($props);
        case 'LoadingIndicator':
            return ssr_loading_indicator($props);
        case 'Head':
        case 'HeadContent':
        case 'Slot':
        case 'PropSlot':
            return '';
    }
    throw new \RuntimeException('Component "' . $name . '" was not found while rendering SSR HTML. Declare it with the component keyword, import it, or register it in the component registry.');
}

function ssr_document(string $body, string $head, array $options = []): string {
    $headExtra = (string)($options['headExtra'] ?? '');
    $cssUrls = is_array($options['cssUrls'] ?? null) ? $options['cssUrls'] : [];
    $clientScriptUrl = (string)($options['clientScriptUrl'] ?? '');
    $clientIntegrity = (string)($options['clientScriptIntegrity'] ?? '');
    $lower = strtolower($head);
    $parts = [];
    if ($headExtra !== '') $parts[] = trim($headExtra);
    if (!str_contains($lower, 'charset')) $parts[] = '<meta charset="utf-8" />';
    if (!str_contains($lower, 'viewport')) $parts[] = '<meta name="viewport" content="width=device-width, initial-scale=1" />';
    foreach ($cssUrls as $url) $parts[] = '<link rel="stylesheet" href="' . ssr_escape_text($url) . '" />';
    if ($head !== '') $parts[] = $head;
    $dataScript = ssr_data_script();
    if ($dataScript !== '') $parts[] = $dataScript;
    $script = '';
    if ($clientScriptUrl !== '') {
        $script = '<script type="module" src="' . ssr_escape_text($clientScriptUrl) . '"';
        if ($clientIntegrity !== '') $script .= ' integrity="' . ssr_escape_text($clientIntegrity) . '" crossorigin="anonymous"';
        $script .= '></script>';
    }
    return "<!DOCTYPE html>\n<html>\n<head>\n" . implode("\n", $parts) . "</head>\n<body>\n<div id=\"root\">\n" . $body . "\n</div>\n" . $script . "</body>\n</html>";
}

function resolve_previous_route(array $headers, string $url): array {
    $get = function (string $name) use ($headers): ?string {
        $key = strtolower($name);
        foreach ($headers as $k => $v) if (strtolower((string)$k) === $key) return is_array($v) ? (string)($v[0] ?? '') : (string)$v;
        return null;
    };
    $candidates = [
        ['x-vesk-previous-route', $get('x-vesk-previous-route')],
        ['x-return-to', $get('x-return-to')],
        ['referer', $get('referer')],
    ];
    foreach ($candidates as [$source, $value]) {
        if (!is_string($value) || $value === '') continue;
        if ($value[0] !== '/') {
            $parts = parse_url($value);
            if (!is_array($parts) || empty($parts['path'])) continue;
            $value = $parts['path'] . (isset($parts['query']) ? '?' . $parts['query'] : '');
        }
        if (str_starts_with($value, '//') || str_starts_with($value, '/\\')) continue;
        return ['route' => $value, 'source' => $source];
    }
    $parsed = parse_url($url);
    if (is_array($parsed) && !empty($parsed['query'])) {
        parse_str($parsed['query'], $q);
        foreach (['next', 'returnTo'] as $key) {
            if (!empty($q[$key]) && is_string($q[$key]) && $q[$key][0] === '/' && !str_starts_with($q[$key], '//')) {
                return ['route' => $q[$key], 'source' => 'query'];
            }
        }
    }
    return ['route' => null, 'source' => null];
}

`;

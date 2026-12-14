<?php
$bootstrap = __DIR__ . '/vesk/runtime/bootstrap.php';
if (!is_file($bootstrap)) {
  http_response_code(500);
  header('Content-Type: text/plain; charset=utf-8');
  echo 'Vesk PHP runtime is missing.';
  exit;
}
require $bootstrap;
vesk_handle_request(__DIR__);

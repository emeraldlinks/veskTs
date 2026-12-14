<?php
return [
  'routes' => require __DIR__ . '/manifest.php',
  'prerendered' => require __DIR__ . '/prerendered.php',
  'boundaries' => ['not-found' => [['prefix' => '', 'file' => 'vesk/prerendered/boundaries/not-found/index.html'], ['prefix' => '/store', 'file' => 'vesk/prerendered/boundaries/not-found/store/index.html']], 'error' => [['prefix' => '', 'file' => 'vesk/prerendered/boundaries/error/index.html'], ['prefix' => '/store', 'file' => 'vesk/prerendered/boundaries/error/store/index.html']]],
];

<?php
return [
  'version' => 1,
  'target' => 'php',
  'basePath' => '/',
  'minimumPhp' => '8.2',
  'database' => 'mysql',
  'trailingSlash' => 'ignore',
  'healthPath' => '/__vesk/health',
  'maxBodyBytes' => 1048576,
  'publicDir' => 'public',
  'storageDir' => 'storage',
  'appEnv' => getenv('VESK_APP_ENV') ?: 'production',
  'security' => ['X-Frame-Options' => 'DENY', 'X-Content-Type-Options' => 'nosniff', 'Referrer-Policy' => 'strict-origin-when-cross-origin', 'Strict-Transport-Security' => 'max-age=31536000; includeSubDomains', 'X-XSS-Protection' => '0', 'Content-Security-Policy' => 'default-src \'self\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; font-src \'self\'; frame-src \'self\'; connect-src \'self\'; object-src \'none\'; base-uri \'self\'; form-action \'self\''],
  'pluginLocals' => ['pwaHeadTags' => '<link rel="manifest" href="/manifest.webmanifest" />
<meta name="theme-color" content="#4f46e5" />
<meta name="application-name" content="Test App" />
<meta name="apple-mobile-web-app-title" content="VeskTest" />
<link rel="apple-touch-icon" href="/icon-192.png" />
<link rel="apple-touch-icon" href="/icon-512.png" />
<script src="/pwa-init.js" defer></script>', 'pwaManifestLink' => '<link rel="manifest" href="/manifest.webmanifest" />', 'pwaSwRegister' => '<script src="/pwa-init.js" defer></script>', 'pwaMetaThemeColor' => '<meta name="theme-color" content="#4f46e5" />', 'pwaName' => 'Test App', 'pwaShortName' => 'VeskTest'],
  'pluginHeaders' => [],
  'hasMiddleware' => true,
  'hasEvents' => true,
];

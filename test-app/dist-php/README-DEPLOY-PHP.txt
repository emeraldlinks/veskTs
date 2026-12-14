Vesk PHP deployment

Requirements
- PHP 8.2+ (PHP-FPM/Apache/LiteSpeed)
- ext-json, ext-mbstring recommended
- ext-pdo_mysql / ext-pdo for MySQL/MariaDB (optional)
- Node.js 18+ only when the build reports 'node sidecar' API routes
- Apache mod_rewrite or equivalent rewrites

Install (cPanel / shared hosting, no SSH required)
1. Build locally: npx vesk build --target php
2. Zip the dist folder contents (or use: npx vesk deploy --target php --zip)
3. Upload the zip in cPanel File Manager.
4. Extract into public_html (or your domain document root).
5. Copy .env.example to .env and set values if needed.
6. Visit your domain.

Notes
- public/ contains static assets. index.php is the front controller.
- vesk/ and storage/ must not be publicly writable/exposed beyond what .htaccess allows.
- If your host ignores .htaccess, configure equivalent rewrites so non-file requests go to index.php.
- Dynamic SSR pages must be prerendered at build time for PHP hosting. Most API routes compile to native PHP. Routes that import JS-only packages are bundled into vesk/node-api-reference and run through Node per request; set VESK_NODE_BIN if 'node' is not on PATH.
- For full server runtime support use: npx vesk build --target node

Validation
Run locally: php vesk/runtime/bootstrap.php --check /

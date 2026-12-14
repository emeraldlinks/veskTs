<?php
declare(strict_types=1);
// @vesk-generated middleware chain — do not edit.

return [
static function($ctx, $next) {
    if (\Vesk\Rt\truthy((\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'url'), 'pathname') === '/api/mw-scope/source'))) {
      return $next('/api/mw-scope/target');
    }
    return $next();
}
,
];

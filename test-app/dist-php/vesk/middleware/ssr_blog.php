<?php
declare(strict_types=1);
// @vesk-generated middleware chain — do not edit.

return [
static function($ctx, $next) {
    $ctx->set('blogMiddleware', 'active');
    $ctx->set('blogViewCount', \Vesk\Rt\add(\Vesk\Rt\or_value(\Vesk\Rt\to_num($ctx->get('blogViewCount')), 0), 1));
    $ctx->header('x-blog-mw', 'active');
    return $next();
}
,
];

<?php
declare(strict_types=1);
// @vesk-generated middleware chain — do not edit.

return [
static function($ctx, $next) {
    $ctx->set('user', \Vesk\Rt\PhpObject::from(['id' => 1, 'name' => 'Alice']));
    $ctx->set('db', \Vesk\Rt\PhpObject::from(['query' => function () {
  return 'db-result';
}]));
    $ctx->set('startTime', \Vesk\Rt\now_ms());
    error_log(\Vesk\Rt\join_logs(['user: ', $ctx->get('user')]));
    $session = (\Vesk\Rt\truthy(\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'cookies'), 'get')) ? \Vesk\Rt\prop($ctx, 'cookies')->get('session') : $ctx->cookie('session'));
    if (\Vesk\Rt\truthy($session)) {
      $ctx->header('x-session-seen', $session);
    }
    $eventSession = $ctx->get('eventSession');
    if (\Vesk\Rt\truthy($eventSession)) {
      $ctx->header('x-event-session-seen', \Vesk\Rt\to_str($eventSession));
    }
    $eventSessionDirect = $ctx->get('eventSessionDirect');
    if (\Vesk\Rt\truthy($eventSessionDirect)) {
      $ctx->header('x-event-session-direct', \Vesk\Rt\to_str($eventSessionDirect));
    }
    $ctx->header('x-header-map', (\Vesk\Rt\truthy(true) ? '1' : '0'));
    $ctx->header('x-header-size', \Vesk\Rt\to_str(\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'headers'), 'size')));
    $probeHeader = \Vesk\Rt\header_get($ctx->headers, 'x-probe');
    if (\Vesk\Rt\truthy($probeHeader)) {
      $ctx->header('x-header-probe', $probeHeader);
    }
    $eventHeader = $ctx->get('eventHeader');
    if (\Vesk\Rt\truthy($eventHeader)) {
      $ctx->header('x-event-header-seen', \Vesk\Rt\to_str($eventHeader));
    }
    $ctx->header('x-event-header-map', (\Vesk\Rt\truthy($ctx->get('eventHeaderIsMap')) ? '1' : '0'));
    $previousRouteFromContext = \Vesk\Rt\prop($ctx, 'previousRoute');
    $previousRouteSource = \Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'previousRouteInfo'), 'source');
    if (\Vesk\Rt\truthy($previousRouteFromContext)) {
      $ctx->header('x-previous-route-ctx', $previousRouteFromContext);
    }
    if (\Vesk\Rt\truthy($previousRouteSource)) {
      $ctx->header('x-previous-route-source', $previousRouteSource);
    }
    if (\Vesk\Rt\truthy(\Vesk\Rt\and_value((\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'url'), 'pathname') === '/api/previous-route'), (\Vesk\Rt\prop($ctx, 'url')->getQuery('set') === '1')))) {
      ($ctx['previousRoute'] = '/set-by-middleware');
    }
    if (\Vesk\Rt\truthy((\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'url'), 'pathname') === '/api/mw-rewrite'))) {
      return $next(\Vesk\Rt\or_value(\Vesk\Rt\prop($ctx, 'url')->getQuery('to'), '/api/mw-rewrite-target'));
    }
    if (\Vesk\Rt\truthy((\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'url'), 'pathname') === '/mw-rewrite'))) {
      return $next('/mw-rewrite-target');
    }
    if (\Vesk\Rt\truthy((\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'url'), 'pathname') === '/mw-page-to-api'))) {
      return $next('/api/mw-rewrite-target');
    }
    if (\Vesk\Rt\truthy(\Vesk\Rt\or_value((\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'url'), 'pathname') === '/mw-cookie'), (\Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'url'), 'pathname') === '/api/mw-cookie')))) {
      $res = $next();
      if (\Vesk\Rt\truthy($res)) {
        $res->setCookie('mw_seen', '1', \Vesk\Rt\PhpObject::from(['path' => '/', 'httpOnly' => false, 'secure' => false]));
        $res->setCookie('mw_clear', 'x', \Vesk\Rt\PhpObject::from(['path' => '/']));
        $res->clearCookie('mw_clear', \Vesk\Rt\PhpObject::from(['path' => '/']));
        $res->setHeader('x-mw', 'ok');
      }
      return $res;
    }
    return $next();
}
,
];

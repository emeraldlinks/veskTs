<?php
declare(strict_types=1);
// @vesk-generated server events — do not edit.

function __vesk_onStart($ctx) {
    $ctx->set('eventsBooted', 'events-online');
}

function __vesk_onRequest($ctx) {
    $hits = \Vesk\Rt\or_value($ctx->get('eventsHits'), 0);
    $ctx->set('eventsHits', \Vesk\Rt\add($hits, 1));
    $session = \Vesk\Rt\prop($ctx, 'cookies')->get('session');
    $ctx->set('eventSession', ($session ?? null));
    $direct = \Vesk\Rt\prop(\Vesk\Rt\prop($ctx, 'cookies'), 'session');
    $ctx->set('eventSessionDirect', ($direct ?? null));
    $ctx->set('eventHeaderIsMap', true);
    $ctx->set('eventHeader', (\Vesk\Rt\header_get($ctx->headers, 'x-probe') ?? null));
}

return ['onStart' => '__vesk_onStart', 'onRequest' => '__vesk_onRequest'];

function GET(req) {
  return Response.json({
    previous: req.previousRoute,
    source: req.previousRouteInfo.source,
    headers: Object.fromEntries(req.previousRouteInfo.headers)
  });
}
export {
  GET
};

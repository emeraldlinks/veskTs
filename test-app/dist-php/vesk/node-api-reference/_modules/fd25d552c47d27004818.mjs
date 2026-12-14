import { VeskResponse } from "@vesk/runtime/server";
async function GET(req) {
  return VeskResponse.json({
    secure: true,
    user: req.locals?.user || null,
    service: req.locals?.serviceName || null,
    pluginValue: req.locals?.pluginValue || null
  }).setCsp("default-src 'none'").setSecurityHeader("X-Custom", "custom-val").cache(60);
}
export {
  GET
};

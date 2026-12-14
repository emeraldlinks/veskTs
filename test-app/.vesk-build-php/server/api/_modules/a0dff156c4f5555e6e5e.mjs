import { VeskResponse } from "@vesk/runtime/server";
async function GET() {
  return VeskResponse.json({ target: "mw-rewrite-target" });
}
export {
  GET
};

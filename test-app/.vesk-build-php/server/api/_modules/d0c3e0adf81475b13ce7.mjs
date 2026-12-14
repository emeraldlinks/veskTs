import { VeskResponse } from "@vesk/runtime/server";
async function GET() {
  return VeskResponse.json({ target: "mw-scope-target" });
}
export {
  GET
};

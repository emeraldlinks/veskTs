import { VeskResponse } from "@vesk/runtime/server";
async function GET() {
  return VeskResponse.json({ source: "mw-rewrite" });
}
export {
  GET
};

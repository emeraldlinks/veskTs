import { VeskResponse } from "@vesk/runtime/server";
async function GET(req) {
  return VeskResponse.json({ error: "unauthorized" }, { status: 401 });
}
export {
  GET
};

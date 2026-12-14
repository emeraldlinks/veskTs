import { VeskResponse } from "@vesk/runtime/server";
async function GET() {
  return VeskResponse.json({ ok: true });
}
export {
  GET
};

import { VeskResponse } from "@vesk/runtime/server";
async function POST(req) {
  const form = await req.formDataAs();
  return VeskResponse.json({
    ok: true,
    name: form.name,
    email: form.email,
    message: form.message ?? "",
    subscribe: form.subscribe === true || String(form.subscribe) === "on"
  });
}
export {
  POST
};

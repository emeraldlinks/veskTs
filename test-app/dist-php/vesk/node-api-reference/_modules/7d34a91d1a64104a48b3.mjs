import { VeskResponse } from "@vesk/runtime/server";
async function POST(req) {
  const form = await req.formDataAs();
  const tags = Array.isArray(form.tags) ? form.tags : form.tags ? [form.tags] : [];
  const avatar = form.avatar;
  return VeskResponse.json({
    ok: true,
    title: form.title,
    tags,
    file: avatar instanceof File ? { name: avatar.name, size: avatar.size, type: avatar.type } : null
  });
}
export {
  POST
};

import { VeskResponse, notFound, signCookie, useParams } from "@vesk/runtime/server";
const config = { csrf: false, maxDuration: 5 };
async function beforeRequest(req) {
  if (new URL(req.url).searchParams.get("short") === "1") {
    return VeskResponse.json({ shortCircuited: true });
  }
  return void 0;
}
async function afterRequest(_req, res) {
  if (res instanceof Response) {
    try {
      res.headers.set("x-after-hook", "ran");
    } catch {
    }
  }
  return res;
}
async function GET(req) {
  const url = new URL(req.url);
  if (url.searchParams.get("gone") === "1") notFound();
  if (url.searchParams.get("away") === "1") return Response.redirect("https://example.com/", 302);
  return { plain: "object", notAResponse: true };
}
async function POST(req) {
  const body = await req.json();
  if (body.big) {
    return { tooLarge: true };
  }
  return VeskResponse.json({ echoed: body, signed: await signCookie("sid", "abc") }).setStatus(201);
}
async function PUT() {
  const params = await useParams();
  return VeskResponse.json({ put: true, params });
}
export {
  GET,
  POST,
  PUT,
  afterRequest,
  beforeRequest,
  config
};

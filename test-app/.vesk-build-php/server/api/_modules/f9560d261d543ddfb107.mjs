import ORMManager from "slintorm";
async function GET() {
  return Response.json({ ok: true, orm: typeof ORMManager });
}
export {
  GET
};

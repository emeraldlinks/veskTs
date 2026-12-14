async function GET(request, { params }) {
  const { msg } = await params;
  return Response.json({ message: msg || "(empty)", method: "GET" });
}
export {
  GET
};

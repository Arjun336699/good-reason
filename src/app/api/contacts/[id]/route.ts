import { deskId } from "@/server/desk";
import { deleteContact, listContacts } from "@/store/workspace";

export async function DELETE(
  _request: Request,
  { params }: RouteContext<"/api/contacts/[id]">,
) {
  const { id } = await params;
  const desk = await deskId();
  await deleteContact(desk, id);
  return Response.json({ contacts: await listContacts(desk) });
}

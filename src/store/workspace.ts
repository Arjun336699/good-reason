import "server-only";
import { DEFAULT_PLAYBOOK, defaultContacts } from "@/playbook/default";
import { RECORDINGS } from "@/playbook/recorded";
import type { Contact, Playbook } from "@/playbook/types";
import { db, toJson } from "./db";
import { newId } from "./ids";
import { addRecording } from "./recordings";

/**
 * Every visitor gets a desk of their own: their playbook, their records, their runs. It
 * hangs on a random id in a cookie, so nobody has to sign in to try the app.
 */
export async function openWorkspace(id: string): Promise<void> {
  const database = await db();
  const made = await database.query(
    `insert into workspace (id, playbook) values ($1, $2)
     on conflict (id) do nothing returning id`,
    [id, toJson(DEFAULT_PLAYBOOK)],
  );
  if (made.length === 0) return;
  for (const contact of defaultContacts(new Date()))
    await addContact(id, contact);
  await Promise.all(RECORDINGS.map((run) => addRecording(id, run)));
}

export async function getPlaybook(workspaceId: string): Promise<Playbook> {
  const rows = await (await db()).query<{ playbook: Playbook }>(
    "select playbook from workspace where id = $1",
    [workspaceId],
  );
  return rows[0]?.playbook ?? DEFAULT_PLAYBOOK;
}

export async function savePlaybook(
  workspaceId: string,
  playbook: Playbook,
): Promise<void> {
  await (await db()).query("update workspace set playbook = $2 where id = $1", [
    workspaceId,
    toJson(playbook),
  ]);
}

type ContactRow = Omit<Contact, "lastTouch"> & { last_touch: string | null };

export async function listContacts(workspaceId: string): Promise<Contact[]> {
  const rows = await (await db()).query<ContactRow>(
    `select id, name, company, email, standing, owner, last_touch, note
       from contact where workspace_id = $1 order by created_at, name`,
    [workspaceId],
  );
  return rows.map(({ last_touch, ...row }) => ({
    ...row,
    lastTouch: last_touch,
  }));
}

export async function addContact(
  workspaceId: string,
  contact: Omit<Contact, "id">,
): Promise<void> {
  await (await db()).query(
    `insert into contact (id, workspace_id, name, company, email, standing, owner, last_touch, note, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, clock_timestamp())`,
    [
      newId(),
      workspaceId,
      contact.name,
      contact.company,
      contact.email,
      contact.standing,
      contact.owner,
      contact.lastTouch,
      contact.note,
    ],
  );
}

export async function deleteContact(
  workspaceId: string,
  id: string,
): Promise<void> {
  await (await db()).query(
    "delete from contact where workspace_id = $1 and id = $2",
    [workspaceId, id],
  );
}

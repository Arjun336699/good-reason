/** What the owner sees after the first deploy, until a database is connected. */
export function MissingDatabase() {
  return (
    <div className="max-w-[40rem] pt-10">
      <h1 className="text-display font-bold">One thing is still missing</h1>
      <p className="mt-2 text-lead text-ink-2">
        Good Reason keeps its desks and drafts in a database, and none is
        connected yet.
      </p>
      <ol className="mt-6 list-decimal space-y-2 pl-5">
        <li>Open this project in Vercel and go to Storage.</li>
        <li>Create a Neon database and connect it to this project.</li>
        <li>Redeploy.</li>
      </ol>
    </div>
  );
}

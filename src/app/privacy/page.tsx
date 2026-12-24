export const metadata = { title: 'Privacy · AVEL BRAIN' };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-mist-200">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-azure-300">Privacy</p>
      <h1 className="mt-2 font-display text-[26px] font-semibold text-mist-50">How AVEL BRAIN handles your data</h1>
      <div className="mt-6 space-y-4 text-[13.5px] leading-relaxed text-mist-300">
        <p>
          AVEL BRAIN is self-hosted. Your workspace data, uploaded files and API keys stay on the server you run. Avel does not receive your data.
        </p>
        <p>
          When you connect an AI provider, the prompts and context needed for an answer are sent to that provider, as described by its own terms. Web research sends search queries to the search provider you configure.
        </p>
        <p>
          The workspace owner can set a data retention period in Workspace Settings. Logs older than that period are deleted automatically.
        </p>
        <p>
          You can export or back up your workspace data at any time from Workspace Settings. Deleting the workspace removes its data from the database. Files in the uploads folder must be removed on the server.
        </p>
        <p>
          Workspace administrators can see application errors logged inside the workspace (browser errors, failed page loads and server errors) to fix problems. Error logs never contain model prompts or API keys.
        </p>
      </div>
    </main>
  );
}

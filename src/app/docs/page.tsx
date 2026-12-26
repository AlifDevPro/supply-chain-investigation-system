import { editor, publicDocs, readDocs } from "./store";
import Story from "./story";
import "./docs.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inside Supply Chain Investigation", robots: { index: false, follow: false } };

export default async function Page() {
  const page = await publicDocs().catch(() => null);
  if (page) return <Story {...page} />;

  const manager = await editor().catch(() => null);
  if (manager) {
    const state = await readDocs(manager.tenantId).catch(() => null);
    if (state) {
      return (
        <>
          <a className="backEdit" href="/docs/admin">Private preview · Edit &amp; publish ↗</a>
          <Story book={state.draft} ttl={0} version={state.version} stats={null} preview />
        </>
      );
    }
    return <main className="studio"><h1>Studio unavailable</h1><p>Check the database connection and migration 0016.</p></main>;
  }

  return (
    <main className="book">
      <div>
        <h1>Not Available</h1>
        <p>Public access is closed.</p>
        <a href="/docs/admin" className="pill">Manager studio →</a>
        <a href="/login">Sign in</a>
      </div>
    </main>
  );
}

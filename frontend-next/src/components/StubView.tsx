"use client";

/* Placeholder for Contacts / Calendar / Tasks / Preferences — matches the
 * sidebar + toolbar + body shell so it drops into the same layout as Mail.
 * Each gets its own real build-out in a follow-up. */
export function StubView({
  title,
  newLabel,
}: {
  title: string;
  newLabel: string;
  icon: string;
}) {
  return (
    <section className="appview">
      <aside className="sidebar">
        <div className="newmsg-wrap">
          <button className="newmsg" disabled>
            <span className="newmsg__icon" aria-hidden="true" />
            {newLabel}
          </button>
        </div>
      </aside>
      <main className="main">
        <div className="toolbar" role="toolbar" />
        <div className="stub-body">
          <p>{title} is coming in a follow-up build — this keeps the same shell and tab.</p>
        </div>
      </main>
    </section>
  );
}

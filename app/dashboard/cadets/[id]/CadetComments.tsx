"use client";

import { useState } from "react";
import { addCadetComment, updateCadetComment, deleteCadetComment } from "../_actions";

export type CommentRecord = {
  id: string;
  body: string;
  authorName: string;
  createdAt: string;
  mine: boolean;
};

/**
 * Instructor and staff comments. Staff-only — this section has no public
 * or cadet-facing counterpart, which is what lets it be candid enough to
 * be worth writing in.
 */
export default function CadetComments({
  rosterEntryId,
  initialComments,
  editable
}: {
  rosterEntryId: string;
  initialComments: CommentRecord[];
  editable: boolean;
}) {
  const [comments, setComments] = useState(initialComments);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!draft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await addCadetComment(rosterEntryId, draft);
      setComments((prev) => [saved, ...prev]);
      setDraft("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save that comment.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(id: string) {
    setBusy(true);
    setError(null);
    try {
      await updateCadetComment(id, editText);
      setComments((prev) => prev.map((c) => (c.id === id ? { ...c, body: editText.trim() } : c)));
      setEditingId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update that comment.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteCadetComment(id);
      setComments((prev) => prev.filter((c) => c.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete that comment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dash-card dash-card--full">
      <header className="dash-card__header">
        <h2>Instructor &amp; staff comments ({comments.length})</h2>
      </header>
      <p className="content-block__empty">
        Not visible to the cadet. Write what a future Personnel Officer would need to know.
      </p>

      {error && <p className="field-error">{error}</p>}

      {editable && (
        <div className="cp-commentbox">
          <label className="form-label">
            New comment
            <textarea
              className="form-input"
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Observed performance, leadership, standards, or anything a promotion board should weigh."
            />
          </label>
          <button className="btn-small btn-small--primary" onClick={add} disabled={busy || !draft.trim()}>
            {busy ? "Saving…" : "Add comment"}
          </button>
        </div>
      )}

      {comments.length === 0 ? (
        <p className="content-block__empty">No comments on this cadet yet.</p>
      ) : (
        <ul className="cp-comments">
          {comments.map((c) => (
            <li className="cp-comment" key={c.id}>
              <p className="cp-comment__meta">
                <strong>{c.authorName}</strong> ·{" "}
                {new Date(c.createdAt).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric"
                })}
              </p>

              {editingId === c.id ? (
                <>
                  <textarea
                    className="form-input"
                    rows={3}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                  />
                  <div className="cp-comment__actions">
                    <button className="btn-small btn-small--primary" onClick={() => saveEdit(c.id)} disabled={busy}>
                      Save
                    </button>
                    <button className="btn-small" onClick={() => setEditingId(null)} disabled={busy}>
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="cp-comment__body">{c.body}</p>
                  {editable && c.mine && (
                    <div className="cp-comment__actions">
                      <button
                        className="btn-small"
                        onClick={() => {
                          setEditingId(c.id);
                          setEditText(c.body);
                        }}
                        disabled={busy}
                      >
                        Edit
                      </button>
                      <button className="btn-small" onClick={() => remove(c.id)} disabled={busy}>
                        Delete
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

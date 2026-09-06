"use client";

import { useState } from "react";
import type { QuestionType } from "@prisma/client";

export type PrintableQuestion = {
  id: string;
  questionText: string;
  type: QuestionType;
  points: number;
  choiceA: string | null;
  choiceB: string | null;
  choiceC: string | null;
  choiceD: string | null;
  correctChoice: string | null;
  answerKey: string | null;
};

const CHOICE_KEYS = ["A", "B", "C", "D"] as const;

/**
 * The paper form of a promotion test.
 *
 * Three parts, each independently switchable because they go to
 * different people: the QUESTION BOOKLET (the cadet reads it), the
 * ANSWER SHEET (the cadet writes on it, the grader marks it), and the
 * ANSWER KEY (grading department only, and only if the server sent it).
 *
 * Separating the answer sheet from the booklet is the whole reason this
 * prints usefully: a grader marking a one-page answer sheet can total a
 * score in under a minute and hand Personnel a number, which is exactly
 * what step 3 of the process asks for. It also means one booklet can be
 * reused across a flight while each cadet gets a fresh sheet.
 */
export default function PrintableTest({
  rankLabel,
  questions,
  totalPoints,
  canSeeAnswerKey
}: {
  rankLabel: string;
  questions: PrintableQuestion[];
  totalPoints: number;
  canSeeAnswerKey: boolean;
}) {
  const [showBooklet, setShowBooklet] = useState(true);
  const [showAnswerSheet, setShowAnswerSheet] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [writingLines, setWritingLines] = useState(3);

  const writtenCount = questions.filter((q) => q.type !== "multiple_choice").length;

  return (
    <>
      <div
        className="print-toolbar no-print"
        style={{ gap: "1rem", alignItems: "flex-end", flexWrap: "wrap", justifyContent: "flex-start" }}
      >
        <fieldset className="print-opts">
          <legend className="print-opts__legend">Include</legend>
          <label className="print-opts__check">
            <input type="checkbox" checked={showBooklet} onChange={(e) => setShowBooklet(e.target.checked)} />
            Question booklet
          </label>
          <label className="print-opts__check">
            <input type="checkbox" checked={showAnswerSheet} onChange={(e) => setShowAnswerSheet(e.target.checked)} />
            Answer sheet
          </label>
          {canSeeAnswerKey && (
            <label className="print-opts__check">
              <input type="checkbox" checked={showKey} onChange={(e) => setShowKey(e.target.checked)} />
              Answer key <span className="print-opts__warn">(grader only)</span>
            </label>
          )}
        </fieldset>

        {showBooklet && writtenCount > 0 && (
          <label className="form-label" style={{ maxWidth: "14rem" }}>
            Writing lines per written question
            <select
              className="form-input"
              value={writingLines}
              onChange={(e) => setWritingLines(Number(e.target.value))}
            >
              {[2, 3, 4, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n} lines
                </option>
              ))}
            </select>
          </label>
        )}

        <button className="btn-small btn-small--primary" onClick={() => window.print()}>
          <i className="fa-solid fa-print" aria-hidden="true" /> Print / Save as PDF
        </button>
      </div>

      {showKey && (
        <p className="no-print print-opts__warnbox">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> The answer key is included in this
          print job. Do not hand it to a cadet.
        </p>
      )}

      <div className="print-sheet print-flow">
        {/* ---------------- Question booklet ---------------- */}
        {showBooklet && (
          <section className="ptest">
            <div className="print-sheet__header">
              <h1>{rankLabel} — Promotion Test</h1>
              <p>
                Logan High School AFJROTC OH-20221 &middot; {questions.length} question
                {questions.length === 1 ? "" : "s"} &middot; {totalPoints} point{totalPoints === 1 ? "" : "s"} possible
              </p>
            </div>

            <CadetBlock />

            <p className="ptest__instructions">
              <strong>Instructions.</strong> Answer every question. For multiple choice, circle one letter, or mark
              the attached answer sheet if your flight commander gives you one. For written questions, answer in
              complete sentences in the space provided. Do not write on this booklet if you were told to use the
              answer sheet.
            </p>

            <ol className="ptest__list">
              {questions.map((q) => (
                <li key={q.id} className="ptest__q">
                  <p className="ptest__qtext">
                    {q.questionText}
                    <span className="ptest__pts">
                      ({q.points} pt{q.points === 1 ? "" : "s"})
                    </span>
                  </p>

                  {q.type === "multiple_choice" ? (
                    <ol className="ptest__choices">
                      {CHOICE_KEYS.map((k) => {
                        const text = q[`choice${k}` as "choiceA"];
                        if (!text) return null;
                        return (
                          <li key={k} className="ptest__choice">
                            <span className="ptest__choice-key">{k}.</span> {text}
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <div className="ptest__lines" aria-hidden="true">
                      {Array.from({ length: q.type === "long_answer" ? writingLines * 2 : writingLines }).map(
                        (_, i) => (
                          <span className="ptest__line" key={i} />
                        )
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* ---------------- Answer sheet ---------------- */}
        {showAnswerSheet && (
          <section className={`ptest ${showBooklet ? "ptest--newpage" : ""}`}>
            <div className="print-sheet__header">
              <h1>{rankLabel} — Answer Sheet</h1>
              <p>Detach and hand in. The grading department marks this sheet and reports the total to Personnel.</p>
            </div>

            <CadetBlock />

            <table className="ptest__sheet">
              <thead>
                <tr>
                  <th style={{ width: "3rem" }}>#</th>
                  <th>Answer</th>
                  <th style={{ width: "5rem" }}>Pts</th>
                  <th style={{ width: "5rem" }}>Earned</th>
                </tr>
              </thead>
              <tbody>
                {questions.map((q, i) => (
                  <tr key={q.id}>
                    <td className="ptest__sheet-num">{i + 1}</td>
                    <td>
                      {q.type === "multiple_choice" ? (
                        <span className="ptest__bubbles">
                          {CHOICE_KEYS.map((k) => {
                            const has = Boolean(q[`choice${k}` as "choiceA"]);
                            return has ? (
                              <span className="ptest__bubble" key={k}>
                                {k}
                              </span>
                            ) : null;
                          })}
                        </span>
                      ) : (
                        <span className="ptest__sheet-written">
                          {q.type === "long_answer" ? "Long answer" : "Short answer"} — graded on the booklet
                        </span>
                      )}
                    </td>
                    <td className="ptest__sheet-num">{q.points}</td>
                    <td />
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={2} style={{ textAlign: "right" }}>
                    Total
                  </th>
                  <th className="ptest__sheet-num">{totalPoints}</th>
                  <th />
                </tr>
              </tfoot>
            </table>

            <div className="ptest__grader">
              <p>
                <span className="ptest__blank ptest__blank--wide" /> <br />
                Graded by (department / name)
              </p>
              <p>
                <span className="ptest__blank" /> <br />
                Date graded
              </p>
              <p>
                <span className="ptest__blank" /> <br />
                Reported to Personnel (date)
              </p>
            </div>
          </section>
        )}

        {/* ---------------- Answer key ---------------- */}
        {showKey && canSeeAnswerKey && (
          <section className={`ptest ${showBooklet || showAnswerSheet ? "ptest--newpage" : ""}`}>
            <div className="print-sheet__header">
              <h1>{rankLabel} — Answer Key</h1>
              <p>Grading department use only. Do not distribute to cadets.</p>
            </div>

            <ol className="ptest__list ptest__list--key">
              {questions.map((q) => (
                <li key={q.id} className="ptest__q">
                  <p className="ptest__qtext">{q.questionText}</p>
                  {q.type === "multiple_choice" ? (
                    <p className="ptest__answer">
                      <strong>{q.correctChoice ?? "—"}</strong>
                      {q.correctChoice && q[`choice${q.correctChoice}` as "choiceA"]
                        ? ` — ${q[`choice${q.correctChoice}` as "choiceA"]}`
                        : ""}
                      <span className="ptest__pts">
                        ({q.points} pt{q.points === 1 ? "" : "s"})
                      </span>
                    </p>
                  ) : (
                    <p className="ptest__answer">
                      {q.answerKey?.trim() ? (
                        q.answerKey
                      ) : (
                        <em>No grading guidance written for this question.</em>
                      )}
                      <span className="ptest__pts">
                        ({q.points} pt{q.points === 1 ? "" : "s"})
                      </span>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </>
  );
}

/* The identity block every paper copy needs. Its own component so the
   booklet and the answer sheet can never drift apart — a grader matching
   a loose answer sheet back to a cadet depends on the two asking for the
   same fields. */
function CadetBlock() {
  return (
    <div className="ptest__cadet">
      <p>
        <span className="ptest__blank ptest__blank--wide" /> <br />
        Cadet name (last, first)
      </p>
      <p>
        <span className="ptest__blank" /> <br />
        Flight
      </p>
      <p>
        <span className="ptest__blank" /> <br />
        Current rank
      </p>
      <p>
        <span className="ptest__blank" /> <br />
        Date
      </p>
    </div>
  );
}

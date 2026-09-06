import Link from "next/link";

/**
 * The promotion process as a set of links, shown on every page that owns
 * one of its steps.
 *
 * The four steps were already named in lib/promotion-process.ts, but
 * nothing on screen connected the PAGES that carry them: a flight
 * commander finished a form and had no route to what happens next, and
 * Personnel had no route back to the form a case came from. Sidebar
 * entries do not express order, so the same four items listed vertically
 * read as four unrelated tools.
 *
 * `current` is the step this page owns, so it renders as the position
 * you are in rather than a link to where you already are.
 */

export type ProcessStep = "flight-evaluation" | "tracker" | "tests" | "scores";

const STEPS: { key: ProcessStep; step: string; label: string; owner: string; href: string }[] = [
  {
    key: "flight-evaluation",
    step: "1",
    label: "Flight Evaluation",
    owner: "Flight Commander",
    href: "/dashboard/promotions/flight-evaluation"
  },
  {
    key: "tests",
    step: "2",
    label: "Testing",
    owner: "Cadet / Commander",
    href: "/dashboard/promotions"
  },
  {
    key: "tracker",
    step: "3–4",
    label: "Grading & Review",
    owner: "Personnel / Superintendent",
    href: "/dashboard/promotions/tracker"
  },
  {
    key: "scores",
    step: "—",
    label: "All Scores",
    owner: "Command staff",
    href: "/dashboard/promotion-scores"
  }
];

export default function ProcessNav({ current }: { current: ProcessStep }) {
  return (
    <nav className="pnav no-print" aria-label="Promotion process">
      <ol className="pnav__list">
        {STEPS.map((s) => {
          const here = s.key === current;
          const body = (
            <>
              <span className="pnav__step">Step {s.step}</span>
              <span className="pnav__label">{s.label}</span>
              <span className="pnav__owner">{s.owner}</span>
            </>
          );
          return (
            <li className={`pnav__item ${here ? "pnav__item--here" : ""}`} key={s.key}>
              {here ? (
                <span className="pnav__link" aria-current="step">
                  {body}
                </span>
              ) : (
                <Link className="pnav__link" href={s.href}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

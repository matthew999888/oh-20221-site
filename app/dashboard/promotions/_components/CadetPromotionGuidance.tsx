import styles from "@/components/dashboard/DashboardGuidance.module.css";
import { RANK_NAMES, TESTABLE_RANKS } from "@/lib/promotion-ranks";

const rankRequirements: Record<number, readonly string[]> = {
  2: ["AFJROTC core values"],
  3: [
    "All previous requirements",
    "Participate in the 30-step drill sequence",
    "10 service hours per semester"
  ],
  4: ["All previous requirements", "6 service hours per semester", "Lead the 30-step drill"],
  5: ["All previous requirements", "8 service hours per semester", "10 hours of LDR per semester"],
  6: ["All previous requirements", "10 service hours per semester", "15-count manual of arms"],
  7: [
    "All previous requirements",
    "3.5 or higher GPA for the semester",
    "Hold a non-flight staff leadership position for one semester"
  ],
  8: [
    "All previous requirements",
    "Able to perform all major drill sequences (14-step color guard, 30-step drill sequence, 15-count manual of arms)",
    "Plan a community service event"
  ],
  9: [
    "All previous requirements",
    "Lead a major unit event",
    "Demonstrate superior leadership",
    "Hold a staff position for two semesters",
    "Write a 3–5 paragraph essay on why you deserve the rank of Chief Master Sergeant",
    "A board may be required to obtain this rank"
  ]
};

export function CadetPromotionProcess() {
  return (
    <section className={`dash-card ${styles.card}`} aria-labelledby="promotion-process">
      <h2 id="promotion-process">Promotion Process</h2>
      <ol className={styles.group}>
        <li>
          <h3>Schedule Your Inspection and Take the Test</h3>
          <p>
            Email your Flight Commander to agree on an inspection time. Complete the{" "}
            <a href="#promotion-tests">online test for your next rank</a> and score <strong>90% or higher</strong>.
          </p>
        </li>
        <li>
          <h3>Flight Commander Inspection</h3>
          <p>
            Your Flight Commander uses the Staff Cadet Evaluation form on the website. Be ready to demonstrate that
            you meet the <a href="#rank-requirements">requirements for your next rank</a>.
          </p>
        </li>
        <li>
          <h3>Personnel Officer Review</h3>
          <p>
            The Personnel Officer reviews and approves your inspection results, grades any required paper tests,
            and verifies that you met all promotion requirements.
          </p>
        </li>
        <li>
          <h3>Superintendent Approval</h3>
          <p>The Superintendent reviews the completed requirements and gives final approval.</p>
        </li>
      </ol>

      <div className={styles.group}>
        <h3>Standards and Questions</h3>
        <p>
          Uphold the AFJROTC Core Values throughout the promotion process. Cheating may result in disciplinary action.
        </p>
        <p>Contact your Flight Commander with questions about promotion.</p>
      </div>
    </section>
  );
}

export function CadetRankRequirements() {
  return (
    <section className={`dash-card ${styles.card}`} aria-labelledby="rank-requirements">
      <h2 id="rank-requirements">AFJROTC Rank Requirements</h2>
      <div className={styles.group}>
        {TESTABLE_RANKS.map((rank) => {
          const { name, abbr } = RANK_NAMES[rank];
          return (
            <section key={rank} className={styles.group}>
              <h3>{name} ({abbr})</h3>
              <ul>
                {rankRequirements[rank].map((requirement) => <li key={requirement}>{requirement}</li>)}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}

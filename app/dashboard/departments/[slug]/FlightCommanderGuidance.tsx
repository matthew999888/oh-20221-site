import Link from "next/link";
import styles from "@/components/dashboard/DashboardGuidance.module.css";

export default function FlightCommanderGuidance() {
  return (
    <>
      <section className={`dash-card ${styles.card}`} aria-labelledby="promotion-evaluations">
        <h2 id="promotion-evaluations">Cadet Promotion Evaluations</h2>
        <ol className={styles.group}>
          <li>
            <h3>Schedule the Evaluation</h3>
            <p>
              Remind cadets during class briefings to email you directly to request a promotion evaluation.
              When a cadet emails you, agree on a time that works for both of you.
            </p>
          </li>
          <li>
            <h3>Conduct the Evaluation</h3>
            <p>Hold the evaluation during or outside class without interrupting instruction or class activities.</p>
          </li>
          <li>
            <h3>Submit and Send to Personnel</h3>
            <p>
              Complete and submit the <Link href="/dashboard/forms/staff-evaluation">Staff Cadet Evaluation form</Link>.
              Review your ratings and notes before submitting. The evaluation goes to Personnel in the Promotion Tracker automatically.
            </p>
          </li>
        </ol>
        <p>Contact the Personnel Officer with questions about the evaluation process.</p>
      </section>

      <section className={`dash-card ${styles.card}`} aria-labelledby="flight-positions">
        <h2 id="flight-positions">Flight Staff Positions</h2>

        <section className={styles.group}>
          <h3>Flight Commander</h3>
          <p><strong>Rank</strong> c/2nd Lt</p>
          <p><strong>Reports to</strong> Deputy Personnel Officer</p>
          <p>
            The Flight Commander is responsible for leading their flight in all activities, maintaining order and
            discipline, and ensuring flight members meet program expectations.
          </p>
          <p><strong>Direct reports</strong> Flight Sergeant and Guidon Bearer (2 direct reports)</p>
          <h4>Key Responsibilities</h4>
          <ul>
            <li>Leads by example in dress, appearance, behavior, and academic performance</li>
            <li>Supervises and prepares semester evaluations for all flight members</li>
            <li>Maintains flight order and discipline at all times</li>
            <li>Manages and supervises the mission and effectiveness of the flight</li>
            <li>Keeps the Deputy Personnel Officer informed on flight status</li>
            <li>Ensures flight compliance with OH-20221 rules, regulations, and policies</li>
            <li>Leads and directs the flight at all unit functions</li>
            <li>Promotes enthusiasm and support of all flight activities</li>
            <li>Plans and coordinates activities including at least one community service event per semester</li>
            <li>Acts as liaison between the flight and SASI/ASI</li>
            <li>Instructs the flight in drill</li>
            <li>Calls the flight to attention and oversees roll calls at the beginning of class</li>
            <li>Dismisses the flight at the end of class</li>
            <li>Assists with weekly uniform inspections</li>
            <li>
              Maintains an alphabetized cadet information folder for each cadet, including
              <ul>
                <li>Weekly Attendance Rosters</li>
                <li>Uniform Inspection Sheets</li>
                <li>Promotion Test Log</li>
                <li>Community Service Logs</li>
                <li>Semester Evaluations</li>
              </ul>
            </li>
            <li>Coordinates PT makeup procedures with flight members</li>
            <li>Notifies flight members of missing uniform wear and PT grades</li>
            <li>Attends Flight Commander training as required</li>
            <li>Informs SASI/ASI of all uniform make-up inspections</li>
            <li>Completes Cadet of the Quarter nomination forms per established timelines</li>
            <li>Maintains the Flight Commander continuity book</li>
          </ul>
          <h4>Time Commitment</h4>
          <p>Approximately 1–2 hours per week outside of class time.</p>
        </section>

        <section className={styles.group}>
          <h3>Flight Sergeant</h3>
          <p><strong>Rank</strong> c/TSgt</p>
          <p><strong>Reports to</strong> Flight Commander</p>
          <p>
            The Flight Sergeant supports the Flight Commander in maintaining flight order and discipline, and serves
            as the primary enlisted leader within the flight.
          </p>
          <h4>Key Responsibilities</h4>
          <ul>
            <li>Maintains flight order and discipline at all times</li>
            <li>Leads roll call at the beginning of class</li>
            <li>Prepares the flight for inspection</li>
            <li>Maintains the current flight roster with ranks and staff positions</li>
            <li>Assists the Flight Commander in drill instruction and classroom activities</li>
            <li>Assists the Flight Commander with flight database maintenance</li>
            <li>Assumes flight leadership when the Flight Commander is absent</li>
            <li>Coordinates with the 1st Sergeant on enlisted matters</li>
          </ul>
          <h4>Time Commitment</h4>
          <p>Minimal time outside of class, with responsibilities primarily in class.</p>
        </section>

        <section className={styles.group}>
          <h3>Guidon Bearer</h3>
          <p><strong>Rank</strong> c/SrA</p>
          <p><strong>Reports to</strong> Flight Commander</p>
          <p>
            The Guidon Bearer is responsible for carrying and maintaining the flight guidon during all formations
            and ceremonies.
          </p>
          <h4>Key Responsibilities</h4>
          <ul>
            <li>Carries the guidon as required by the Flight Commander</li>
            <li>Posts the flight guidon in front of the room at the start of each class</li>
            <li>Returns the guidon to its station at the end of each class</li>
            <li>Maintains guidon flags, poles, and stations in good condition</li>
            <li>Learns proper guidon handling procedures</li>
          </ul>
          <h4>Time Commitment</h4>
          <p>Minimal, with responsibilities primarily in class.</p>
        </section>
      </section>
    </>
  );
}

/**
 * lib/promotion-process.ts
 *
 * Shared vocabulary for the four-step promotion process. Both the
 * Personnel tracker and the cadet profile render stages, so the labels,
 * ordering, and "what happens next" text live here rather than being
 * retyped in each view — a stage that reads differently in two places is
 * a stage two people will describe differently in a meeting.
 */

import type { PromotionStage } from "@prisma/client";

export const PROMOTION_STAGES: PromotionStage[] = [
  "flight_evaluation",
  "testing",
  "grading",
  "superintendent_review",
  "approved",
  "denied"
];

/** The four sequential steps, excluding the two terminal outcomes. */
export const ACTIVE_STAGES: PromotionStage[] = [
  "flight_evaluation",
  "testing",
  "grading",
  "superintendent_review"
];

export type StageInfo = {
  /** 1-4 for the working steps; null for the terminal outcomes. */
  step: number | null;
  label: string;
  /** Who currently holds the packet. */
  owner: string;
  /** The action that moves it out of this stage. */
  nextAction: string;
};

export const STAGE_INFO: Record<PromotionStage, StageInfo> = {
  flight_evaluation: {
    step: 1,
    label: "Flight Evaluation",
    owner: "Flight Commander",
    nextAction: "Personnel emails the flight commander to administer the test."
  },
  testing: {
    step: 2,
    label: "Testing",
    owner: "Flight Commander / Cadet",
    nextAction: "Completed test goes to the grading department."
  },
  grading: {
    step: 3,
    label: "Grading",
    owner: "Grading Department",
    nextAction: "Department reports the score; Personnel files it in the ranking history."
  },
  superintendent_review: {
    step: 4,
    label: "Superintendent Review",
    owner: "Superintendent",
    nextAction: "Superintendent signs to validate the promotion, or denies it."
  },
  approved: {
    step: null,
    label: "Approved",
    owner: "Complete",
    nextAction: "Update the cadet's rank on the roster."
  },
  denied: {
    step: null,
    label: "Denied",
    owner: "Complete",
    nextAction: "A new attempt starts a new case, preserving this one in the history."
  }
};

export function stageLabel(stage: PromotionStage): string {
  const info = STAGE_INFO[stage];
  return info.step ? `Step ${info.step} — ${info.label}` : info.label;
}

/**
 * The departments a paper test can be routed to for grading, per step 3
 * ("sent to the department closest to the responsibility of grading the
 * papers"). Slugs match Role.slug from prisma/seed.ts.
 *
 * ⚠️ ASSUMPTION: which department grades which test was not specified.
 * Training is listed first because promotion testing is squarely its
 * responsibility, but every staff department that plausibly owns test
 * content is selectable rather than hard-routed — the handbook makes
 * this a judgement call per test, not a fixed table.
 */
export const GRADING_DEPARTMENTS: { slug: string; name: string }[] = [
  { slug: "training-officer", name: "Training Officer" },
  { slug: "personnel-officer", name: "Personnel Officer" },
  { slug: "director-of-operations", name: "Director of Operations" },
  { slug: "logistics-officer", name: "Logistics Officer" },
  { slug: "director-of-mission-support", name: "Director of Mission Support" },
  { slug: "finance-officer", name: "Finance Officer" },
  { slug: "public-affairs-officer-communications", name: "Public Affairs (Communications)" },
  { slug: "information-management-officer", name: "Information Management Officer" },
  { slug: "health-and-wellness-officer", name: "Health & Wellness Officer" },
  { slug: "inspector-general", name: "Inspector General" },
  { slug: "stan-eval-officer", name: "Stan Eval Officer" },
  { slug: "special-teams-officer", name: "Special Teams Officer" }
];

export function gradingDeptName(slug: string | null | undefined): string {
  if (!slug) return "—";
  return GRADING_DEPARTMENTS.find((d) => d.slug === slug)?.name ?? slug;
}

/**
 * Percentage for a paper score, or null when the case has not been
 * graded. Guards a zero total so a mis-entered "0 out of 0" renders as
 * "not graded" rather than NaN%.
 */
export function scorePercent(score: number | null, total: number | null): number | null {
  if (score === null || total === null || total <= 0) return null;
  return Math.round((score / total) * 100);
}

/**
 * lib/promotion-reasons.ts
 *
 * The "examples of what to look for" list that the handbook asks to be
 * printed on the Flight Evaluation Form.
 *
 * These exist so that "ready for promotion" is a judgement a flight
 * commander has to *justify* rather than merely assert. The form makes a
 * commander tick the specific observed behaviours, and because every
 * commander ticks from the same list, Personnel can compare two cadets
 * from two different flights without having to interpret two different
 * people's prose. That comparability is what "an unbiased process" buys
 * you; free prose alone would not.
 *
 * ⚠️ ASSUMPTION: the unit's organizational handbook was not supplied, so
 * these criteria are drawn from the evaluation areas the unit already
 * uses on the Staff Cadet Evaluation form (see
 * app/dashboard/forms/staff-evaluation/StaffEvaluationForm.tsx) plus the
 * standard AFJROTC promotion considerations. Edit this one file and both
 * the on-screen form and the printed form update together.
 */

export type PromotionReason = {
  id: string;
  label: string;
  /** Concrete, observable evidence — what a commander should be able to point at. */
  lookFor: string;
};

export type PromotionReasonGroup = {
  id: string;
  label: string;
  reasons: PromotionReason[];
};

export const PROMOTION_REASON_GROUPS: PromotionReasonGroup[] = [
  {
    id: "performance",
    label: "Duty Performance",
    reasons: [
      {
        id: "duties-without-reminding",
        label: "Completes assigned duties without being reminded",
        lookFor:
          "Tasks come back done and on time. You are not chasing this cadet for suspenses."
      },
      {
        id: "quality-of-work",
        label: "Work is accurate and needs little correction",
        lookFor:
          "Paperwork, reports, and details are turned in free of major errors and in the format asked for."
      },
      {
        id: "takes-initiative",
        label: "Takes initiative beyond what was assigned",
        lookFor:
          "Sees something that needs doing and does it, or asks for more responsibility, without being told."
      },
      {
        id: "reliable-attendance",
        label: "Reliable attendance at formations, details, and events",
        lookFor:
          "Shows up, on time, to class and to unit activities. Absences are communicated in advance."
      }
    ]
  },
  {
    id: "bearing",
    label: "Military Bearing & Appearance",
    reasons: [
      {
        id: "uniform-standard",
        label: "Uniform and grooming consistently meet standard",
        lookFor:
          "Passes uniform inspection without prompting on uniform day. Ribbons, insignia, and grooming are correct."
      },
      {
        id: "customs-courtesies",
        label: "Knows and uses customs and courtesies",
        lookFor:
          "Reporting statements, salutes, and address of senior cadets and instructors are correct and habitual."
      },
      {
        id: "drill-proficiency",
        label: "Proficient in drill and ceremonies for their current rank",
        lookFor:
          "Executes movements correctly in formation and can be trusted in a public ceremony."
      }
    ]
  },
  {
    id: "leadership",
    label: "Leadership & Attitude",
    reasons: [
      {
        id: "leads-juniors",
        label: "Sets the example for junior cadets",
        lookFor:
          "Junior cadets copy this cadet's behaviour and it improves the flight when they do."
      },
      {
        id: "corrects-respectfully",
        label: "Willing to correct others, and does it respectfully",
        lookFor:
          "Steps in on a standards problem instead of walking past it, without humiliating anyone."
      },
      {
        id: "team-player",
        label: "Works well with others",
        lookFor: "Pitches in on tasks that are not theirs. Other cadets want this cadet on the detail."
      },
      {
        id: "positive-attitude",
        label: "Positive attitude toward the corps and the chain of command",
        lookFor:
          "Carries out decisions they disagreed with, and raises disagreements through the chain rather than around it."
      },
      {
        id: "accepts-correction",
        label: "Accepts correction and acts on it",
        lookFor:
          "A correction given once does not have to be given again."
      }
    ]
  },
  {
    id: "participation",
    label: "Participation & Time in Grade",
    reasons: [
      {
        id: "time-in-grade",
        label: "Has served the expected time in current grade",
        lookFor: "Meets the unit's minimum time-in-grade for the next rank."
      },
      {
        id: "event-participation",
        label: "Participates in unit events and community service",
        lookFor:
          "Turns out for LDR activities, squadron events, and service hours beyond the minimum asked."
      },
      {
        id: "academics",
        label: "Meets AFJROTC and school academic expectations",
        lookFor:
          "Passing AFJROTC coursework and not academically ineligible for unit activities."
      },
      {
        id: "no-open-discipline",
        label: "No unresolved disciplinary or standards issues",
        lookFor:
          "Nothing open on this cadet that a promotion would look like the unit ignoring."
      }
    ]
  }
];

export const PROMOTION_REASONS: PromotionReason[] = PROMOTION_REASON_GROUPS.flatMap((g) => g.reasons);

const REASON_BY_ID = new Map(PROMOTION_REASONS.map((r) => [r.id, r]));

export function getPromotionReason(id: string): PromotionReason | undefined {
  return REASON_BY_ID.get(id);
}

/**
 * Turns whatever came out of the `reasons` JSON column into a clean list
 * of known reason ids. The column is Json, so it can hold anything a
 * past version of the form wrote; unknown ids are dropped rather than
 * rendered as raw slugs to a reader.
 */
export function parseReasonIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && REASON_BY_ID.has(v));
}

export function reasonLabels(value: unknown): string[] {
  return parseReasonIds(value).map((id) => REASON_BY_ID.get(id)!.label);
}

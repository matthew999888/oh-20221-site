/**
 * lib/permissions.ts
 *
 * ASSUMPTION: no page-key list was specified, so this defines a
 * reasonable set of page keys covering the models scaffolded earlier
 * (announcements, content blocks, guide links, roster, inventory,
 * calendar, galleries, plus admin-only user/role management, the
 * unit-website editor, and the activity log). Add/rename PageKey entries
 * to match your real page list, then adjust ROLE_PAGE_PERMISSIONS
 * accordingly — the enforcement helpers below don't need to change.
 *
 * Model:
 *  - Every Role has a `kind`: basic | department | ldr | admin.
 *  - `admin` always gets edit access to everything.
 *  - `basic` kind roles (Unassigned, Basic Cadet) get view-only access
 *    to a small set of public-ish pages.
 *  - `department` and `ldr` roles get page-specific access defined by
 *    slug below (e.g. the Logistics Officer can edit Inventory; the
 *    Drill Team lead can edit their own roster/calendar entries, etc.)
 *  - A user's *effective* permission on a page is the highest level
 *    granted by ANY of their roles.
 *  - Separately, dept/[slug] and ldr/[slug] pages are each editable only
 *    by the ONE role tied to that exact department/team (see
 *    canEditDepartment / canEditLdr below) — that's an instance-level
 *    check, not a page-key check, since every department/team needs its
 *    own answer to "who can edit *this* page."
 *
 * ADDED IN THIS PASS: `personnel` (full RosterEntry edit — distinct from
 * `roster`, which stays read-only everywhere it's rendered), `ig-inspection`
 * (IG/Stan Eval's fillable rubric — no DB writes, gating just controls who
 * can open the form) and `superintendent-341` (same, for the Superintendent's
 * 341 form). Also added two new department-kind roles, "Uniform Custodian"
 * and "Equipment Custodian" (see prisma/seed.ts), both granted `inventory`
 * edit alongside the Logistics Officer.
 *
 * ADDED FOR THE PROMOTION PROCESS: `flight-evaluation` (step 1 form),
 * `promotion-tracker` (steps 2-4 plus the cadet ranking history),
 * `cadet-profiles` (the per-cadet record — Personnel Officer and
 * command staff only) and `event-sheets`. A "Flight Commander"
 * department role was added to own step 1. It is deliberately given
 * only VIEW on `promotion-tests-admin`, because the printed-test route
 * reads view as "blank test" and edit as "answer key": a flight
 * commander administers the test but never grades it.
 */

export type PageKey =
  | "dashboard"
  | "announcements"
  | "content-blocks"
  | "guide-links"
  | "roster"
  | "personnel"
  | "inventory"
  | "calendar"
  | "gallery"
  | "reactions"
  | "ops-order"
  | "promotions"
  | "promotion-scores"
  | "cadet-guide"
  | "events"
  | "cadet-forms"
  | "staff-forms-review"
  | "ig-inspection"
  | "superintendent-341"
  | "users-admin"
  | "roles-admin"
  | "website-admin"
  | "activity-log"
  | "promotion-tests-admin"
  | "question-of-the-day"
  | "cadet-scores"
  | "flight-evaluation"
  | "promotion-tracker"
  | "cadet-profiles"
  | "event-sheets"
  | "finance-requests";

export type PermissionLevel = "none" | "view" | "edit";

const LEVEL_RANK: Record<PermissionLevel, number> = {
  none: 0,
  view: 1,
  edit: 2
};

export function levelMeetsRequirement(level: PermissionLevel, required: PermissionLevel) {
  return LEVEL_RANK[level] >= LEVEL_RANK[required];
}

function higherLevel(a: PermissionLevel, b: PermissionLevel): PermissionLevel {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

const ALL_PAGE_KEYS: PageKey[] = [
  "dashboard",
  "announcements",
  "content-blocks",
  "guide-links",
  "roster",
  "personnel",
  "inventory",
  "calendar",
  "gallery",
  "reactions",
  "ops-order",
  "promotions",
  "promotion-scores",
  "cadet-guide",
  "events",
  "cadet-forms",
  "staff-forms-review",
  "ig-inspection",
  "superintendent-341",
  "users-admin",
  "roles-admin",
  "website-admin",
  "activity-log",
  "promotion-tests-admin",
  "question-of-the-day",
  "cadet-scores",
  "flight-evaluation",
  "promotion-tracker",
  "cadet-profiles",
  "event-sheets",
  "finance-requests"
];

// Pages every signed-in, approved, role-having user can at least view.
const BASIC_VIEW_PAGES: PageKey[] = [
  // Every cadet answers the daily question, so this one is baseline
  // view access; only staff get "edit", which is what gates authoring.
  "question-of-the-day",
  "dashboard",
  "announcements",
  "content-blocks",
  "guide-links",
  "roster",
  "calendar",
  "gallery",
  "reactions",
  "ops-order",
  "promotions",
  "cadet-guide",
  "events",
  "cadet-forms"
];

type PagePermissionMap = Partial<Record<PageKey, PermissionLevel>>;

// Slugs below must match prisma/seed.ts's slugify() output for the role
// names (e.g. "Logistics Officer" -> "logistics-officer").
const DEPARTMENT_PERMISSIONS: Record<string, PagePermissionMap> = {
  "corps-commander": { announcements: "edit", roster: "edit", calendar: "edit", "ops-order": "edit", "promotion-scores": "view", events: "edit", "staff-forms-review": "view", "promotion-tests-admin": "edit", "question-of-the-day": "edit", "cadet-scores": "view", "cadet-profiles": "view", "promotion-tracker": "view", "event-sheets": "edit", "flight-evaluation": "view", "finance-requests": "view" },
  "vice-corps-commander": { announcements: "edit", roster: "edit", calendar: "edit", "ops-order": "edit", "promotion-scores": "view", events: "edit", "staff-forms-review": "view", "promotion-tests-admin": "edit", "question-of-the-day": "edit", "cadet-scores": "view", "cadet-profiles": "view", "promotion-tracker": "view", "event-sheets": "edit", "flight-evaluation": "view", "finance-requests": "view" },
  "executive-officer": { announcements: "edit", roster: "view", calendar: "edit", "ops-order": "edit", "promotion-scores": "view", events: "edit", "staff-forms-review": "view", "promotion-tests-admin": "edit", "question-of-the-day": "edit", "cadet-scores": "view", "cadet-profiles": "view", "promotion-tracker": "view", "event-sheets": "edit", "flight-evaluation": "view", "finance-requests": "view" },
  superintendent: { roster: "view", inventory: "view", "superintendent-341": "edit", "promotion-scores": "view", "staff-forms-review": "view", "promotion-tests-admin": "edit", "question-of-the-day": "edit", "cadet-scores": "view", "cadet-profiles": "view", "promotion-tracker": "edit", "event-sheets": "edit", "flight-evaluation": "view", "finance-requests": "view" },
  "1st-sergeant": { roster: "view", personnel: "edit", promotions: "edit", "promotion-scores": "view", events: "edit", "staff-forms-review": "view", "promotion-tests-admin": "edit", "question-of-the-day": "edit", "cadet-scores": "view", "cadet-profiles": "view", "promotion-tracker": "view", "event-sheets": "edit", "flight-evaluation": "view" },
  "inspector-general": { "activity-log": "view", roster: "view", "ig-inspection": "edit" },
  "stan-eval-officer": { "activity-log": "view", "ig-inspection": "edit" },
  "director-of-operations": { calendar: "edit", "guide-links": "edit", "ops-order": "edit", events: "edit", "event-sheets": "edit" },
  "personnel-officer": { personnel: "edit", "users-admin": "view", promotions: "edit", events: "edit", "cadet-profiles": "edit", "promotion-tracker": "edit", "promotion-scores": "view", "flight-evaluation": "edit", "event-sheets": "edit", "cadet-scores": "view" },
  "training-officer": { calendar: "edit", "guide-links": "edit", "cadet-guide": "edit", events: "edit", "promotion-tests-admin": "edit", "cadet-scores": "view", "promotion-tracker": "edit", "promotion-scores": "view", "event-sheets": "edit" },
  // Purchase requests are the Finance Officer's queue — they are the
  // only department role with edit, since acting on a request (and, in
  // time, clearing it) is their job and nobody else's.
  "finance-officer": { inventory: "view", "finance-requests": "edit" },
  "public-affairs-officer-communications": {
    announcements: "edit",
    "content-blocks": "edit",
    gallery: "edit",
    "website-admin": "edit"
  },
  // Finance reports to Mission Support, so the director sees the queue
  // without being able to work it.
  "director-of-mission-support": { inventory: "edit", "finance-requests": "view" },
  "logistics-officer": { inventory: "edit" },
  "uniform-custodian": { inventory: "edit" },
  "equipment-custodian": { inventory: "edit" },
  "information-management-officer": {
    "content-blocks": "edit",
    "guide-links": "edit",
    "users-admin": "view",
    "cadet-guide": "edit"
  },
  "health-and-wellness-officer": { "guide-links": "edit" },
  "special-teams-officer": { calendar: "edit" },
  "cadet-project-manager-cpm": { calendar: "edit", announcements: "edit", events: "edit", "event-sheets": "edit" },
  // Step 1 of the promotion process is the flight commander's. They
  // get edit on the flight evaluation form and nothing else new —
  // notably NOT the tracker, since a commander seeing where their
  // picks landed would let them tune the next form to the outcome.
  "flight-commander": { "flight-evaluation": "edit", roster: "view", "promotion-tests-admin": "view" }
};

const LDR_PERMISSIONS: Record<string, PagePermissionMap> = {
  "drill-team": { calendar: "edit", gallery: "edit" },
  "color-guard": { calendar: "edit", gallery: "edit" },
  "raiders-physical-fitness-team": { calendar: "edit", gallery: "edit" },
  "saber-team": { calendar: "edit", gallery: "edit" },
  "marksmanship-team-where-authorized": { calendar: "edit", inventory: "view" },
  "academic-bowl-jlab": { calendar: "edit" },
  cyberpatriot: { calendar: "edit" },
  stellarxplorers: { calendar: "edit" },
  "model-rocketry-team": { calendar: "edit", inventory: "view" },
  "unmanned-aircraft-systems-drone-team": { calendar: "edit", inventory: "view" },
  "robotics-team": { calendar: "edit", inventory: "view" },
  "orienteering-team": { calendar: "edit" },
  "planning-committees-military-ball-awards-ceremony-parades-community-service-etc": {
    calendar: "edit",
    announcements: "edit"
  }
};

const BASE_ROLE_PERMISSIONS: Record<string, PagePermissionMap> = {
  admin: Object.fromEntries(ALL_PAGE_KEYS.map((k) => [k, "edit"])) as PagePermissionMap,
  "basic-cadet": Object.fromEntries(BASIC_VIEW_PAGES.map((k) => [k, "view"])) as PagePermissionMap,
  unassigned: {}
};

export const ROLE_PAGE_PERMISSIONS: Record<string, PagePermissionMap> = {
  ...BASE_ROLE_PERMISSIONS,
  ...DEPARTMENT_PERMISSIONS,
  ...LDR_PERMISSIONS
};

/**
 * Returns the user's effective permission level for a page, given the
 * list of role slugs attached to their session/user record. Roles always
 * "stack up" — if any role grants edit, the user gets edit, even if
 * another role of theirs only grants view or none.
 *
 * Every approved+roled user implicitly gets at least BASIC_VIEW_PAGES at
 * "view" (matching the "Basic Cadet" baseline), regardless of which
 * specific department/LDR roles they hold, since those are additive
 * specializations on top of basic membership.
 */
export function getPagePermission(roleSlugs: string[], page: PageKey): PermissionLevel {
  let level: PermissionLevel = BASIC_VIEW_PAGES.includes(page) ? "view" : "none";

  for (const slug of roleSlugs) {
    const grant = ROLE_PAGE_PERMISSIONS[slug]?.[page];
    if (grant) level = higherLevel(level, grant);
  }

  return level;
}

export function canView(roleSlugs: string[], page: PageKey): boolean {
  return levelMeetsRequirement(getPagePermission(roleSlugs, page), "view");
}

export function canEdit(roleSlugs: string[], page: PageKey): boolean {
  return levelMeetsRequirement(getPagePermission(roleSlugs, page), "edit");
}

// ---------------------------------------------------------------------
// Per-instance permissions for dept/[slug] and ldr/[slug] pages
// ---------------------------------------------------------------------
//
// Unlike the page-key system above (one global permission per kind of
// page), each department and LDR page is editable only by the specific
// role tied to *that* department/LDR (e.g. only the "Logistics Officer"
// role can edit /dept/logistics-officer; only the "Drill Team" role can
// edit /ldr/drill-team). A role's slug is generated from its name via
// the same slugify() used in prisma/seed.ts, so the role slug IS the
// page slug. Admins can always edit every department/LDR page.

export function canEditDepartment(roleSlugs: string[], deptSlug: string): boolean {
  return roleSlugs.includes("admin") || roleSlugs.includes(deptSlug);
}

export function canEditLdr(roleSlugs: string[], ldrSlug: string): boolean {
  return roleSlugs.includes("admin") || roleSlugs.includes(ldrSlug);
}

// ---------------------------------------------------------------------

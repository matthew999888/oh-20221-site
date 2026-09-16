import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";

/**
 * Shared lookups for the dynamic dept/[slug] and ldr/[slug] routes.
 * Department and LDR pages are 1:1 with a Role record (kind "department"
 * or "ldr") — the role's slug IS the page slug.
 */

export async function getDepartmentRole(slug: string) {
  const role = await prisma.role.findFirst({ where: { slug, kind: "department" } });
  if (!role) notFound();
  return role;
}

export async function getLdrRole(slug: string) {
  const role = await prisma.role.findFirst({ where: { slug, kind: "ldr" } });
  if (!role) notFound();
  return role;
}

export function listDepartmentRoles() {
  return prisma.role.findMany({ where: { kind: "department" }, orderBy: { name: "asc" } });
}

export function listLdrRoles() {
  return prisma.role.findMany({ where: { kind: "ldr" }, orderBy: { name: "asc" } });
}

// Default reaction button set seeded for an LDR's announcement reaction
// bar the first time its page is visited, so leads always have something
// to customize rather than a blank/null state.
const DEFAULT_REACTIONS: { emoji: string; label: string }[] = [
  { emoji: "👍", label: "Like" },
  { emoji: "🔥", label: "Hype" },
  { emoji: "👏", label: "Nice" }
];

export async function getOrCreateLdrReactionOptions(ldrSlug: string) {
  const existing = await prisma.reactionOption.findMany({
    where: { ldrSlug },
    orderBy: { order: "asc" }
  });
  if (existing.length > 0) return existing;

  await prisma.$transaction(
    DEFAULT_REACTIONS.map((r, i) => prisma.reactionOption.create({ data: { ...r, ldrSlug, order: i } }))
  );

  return prisma.reactionOption.findMany({ where: { ldrSlug }, orderBy: { order: "asc" } });
}

// ---------------------------------------------------------------------
// Grouping for the department / team indexes
// ---------------------------------------------------------------------
//
// A flat alphabetical list of twenty departments makes the reader scan
// the whole thing to find one page, and tells them nothing about how the
// unit is actually organised. These groups mirror the staff structure so
// the index doubles as an org chart.
//
// ⚠️ ASSUMPTION: the organizational handbook was not supplied, so the
// groupings below are inferred from the role names. Anything not listed
// falls into the trailing "Other" group rather than disappearing, so a
// newly seeded role always shows up somewhere.

export type OrgGroup<T> = { label: string; blurb: string; items: T[] };

const DEPARTMENT_GROUP_ORDER: { label: string; blurb: string; slugs: string[] }[] = [
  {
    label: "Command",
    blurb: "The cadet chain of command.",
    slugs: ["corps-commander", "vice-corps-commander", "executive-officer", "superintendent", "1st-sergeant", "flight-commander"]
  },
  {
    label: "Operations",
    blurb: "Planning, training, and everything the unit does week to week.",
    slugs: ["director-of-operations", "training-officer", "special-teams-officer", "cadet-project-manager-cpm"]
  },
  {
    label: "Mission Support",
    blurb: "Supply, uniforms, money, and the people who keep them straight.",
    slugs: [
      "director-of-mission-support",
      "logistics-officer",
      "uniform-custodian",
      "equipment-custodian",
      "finance-officer",
      "personnel-officer"
    ]
  },
  {
    label: "Standards & Communications",
    blurb: "Inspections, records, and how the unit talks to everyone else.",
    slugs: [
      "inspector-general",
      "stan-eval-officer",
      "public-affairs-officer-communications",
      "information-management-officer",
      "health-and-wellness-officer"
    ]
  }
];

const LDR_GROUP_ORDER: { label: string; blurb: string; slugs: string[] }[] = [
  {
    label: "Drill & Ceremonial",
    blurb: "Teams that represent the unit in uniform, in public.",
    slugs: ["drill-team", "color-guard", "saber-team"]
  },
  {
    label: "Physical & Field",
    blurb: "Fitness, marksmanship, and outdoor competition.",
    slugs: ["raiders-physical-fitness-team", "marksmanship-team-where-authorized", "orienteering-team"]
  },
  {
    label: "Academic & STEM",
    blurb: "Competitions that run on what you know.",
    slugs: [
      "academic-bowl-jlab",
      "cyberpatriot",
      "stellarxplorers",
      "model-rocketry-team",
      "unmanned-aircraft-systems-drone-team",
      "robotics-team"
    ]
  },
  {
    label: "Committees",
    blurb: "Cadet-run planning groups behind unit events.",
    slugs: ["planning-committees-military-ball-awards-ceremony-parades-community-service-etc"]
  }
];

function group<T extends { slug: string }>(
  items: T[],
  order: { label: string; blurb: string; slugs: string[] }[]
): OrgGroup<T>[] {
  const bySlug = new Map(items.map((i) => [i.slug, i]));
  const groups: OrgGroup<T>[] = [];
  const claimed = new Set<string>();

  for (const g of order) {
    const found = g.slugs.map((s) => bySlug.get(s)).filter((x): x is T => Boolean(x));
    found.forEach((f) => claimed.add(f.slug));
    if (found.length) groups.push({ label: g.label, blurb: g.blurb, items: found });
  }

  const rest = items.filter((i) => !claimed.has(i.slug));
  if (rest.length) {
    groups.push({ label: "Other", blurb: "Everything else on the unit's org chart.", items: rest });
  }

  return groups;
}

export function groupDepartments<T extends { slug: string }>(items: T[]): OrgGroup<T>[] {
  return group(items, DEPARTMENT_GROUP_ORDER);
}

export function groupLdrTeams<T extends { slug: string }>(items: T[]): OrgGroup<T>[] {
  return group(items, LDR_GROUP_ORDER);
}

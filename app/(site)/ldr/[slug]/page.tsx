export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canEditLdr } from "@/lib/permissions";
import { getLdrRole, getOrCreateLdrReactionOptions, groupLdrTeams, listLdrRoles } from "@/lib/org";
import PageHeader from "../../PageHeader";
import OrgSiblingNav from "../../OrgSiblingNav";
import LdrContentEditor from "./LdrContentEditor";
import AnnouncementList, { type LdrAnnouncement } from "./AnnouncementList";
import GuideLinkList from "./GuideLinkList";

// Next 15: `params` is a Promise and must be awaited.
export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const role = await getLdrRole(slug);
  return {
    title: role.name,
    description: `News, resources, and info for ${role.name} — OH-20221 AFJROTC.`
  };
}

export default async function LdrPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [role, allTeams] = await Promise.all([getLdrRole(slug), listLdrRoles()]);
  const session = await getServerSession(authOptions);
  const roleSlugs = session?.user.roles ?? [];
  const userId = session?.user.id;
  const editable = canEditLdr(roleSlugs, role.slug);
  const canReact = Boolean(session && session.user.status === "approved" && roleSlugs.length > 0);

  const key = `ldr:${role.slug}`;

  const [block, announcements, guideLinks, reactionOptions] = await Promise.all([
    prisma.contentBlock
      .findUnique({ where: { key }, include: { boxes: { orderBy: { order: "asc" } } } })
      .then(
        (existing) =>
          existing ??
          prisma.contentBlock.create({
            data: { key, title: role.name, description: `News, resources, and info for ${role.name}.` },
            include: { boxes: { orderBy: { order: "asc" } } }
          })
      ),
    prisma.announcement.findMany({
      where: { ldrSlug: role.slug },
      orderBy: [{ pinned: "desc" }, { publishAt: "desc" }]
    }),
    prisma.guideLink.findMany({ where: { ldrSlug: role.slug }, orderBy: { order: "asc" } }),
    getOrCreateLdrReactionOptions(role.slug)
  ]);

  const announcementIds = announcements.map((a) => a.id);
  const votes = announcementIds.length
    ? await prisma.reactionVote.findMany({
        where: { targetType: "Announcement", targetId: { in: announcementIds } }
      })
    : [];

  const announcementsWithReactions: LdrAnnouncement[] = announcements.map((a) => ({
    id: a.id,
    title: a.title,
    body: a.body,
    pinned: a.pinned,
    eventAt: a.eventAt ? a.eventAt.toISOString() : null,
    publishAt: a.publishAt.toISOString(),
    reactions: reactionOptions.map((o) => {
      const votesForOption = votes.filter((v) => v.targetId === a.id && v.reactionOptionId === o.id);
      return {
        optionId: o.id,
        emoji: o.emoji,
        label: o.label,
        count: votesForOption.length,
        votedByMe: Boolean(userId && votesForOption.some((v) => v.userId === userId))
      };
    })
  }));

  return (
    <>
      {/* No <main> here — app/(site)/layout.tsx already provides one, and
          a second would be a duplicate landmark. The old "back to
          dashboard" link was replaced by a breadcrumb because this page
          is public: a signed-out visitor following it hit the login wall. */}
      <PageHeader
        eyebrow="Team or Activity"
        title={role.name}
        crumbs={[{ href: "/ldr", label: "Teams & Activities" }]}
      />

      <div className="pub-section pub-section--tight">
        <div className="pub-wrap">
          <OrgSiblingNav
            groups={groupLdrTeams(allTeams).map((g) => ({
              label: g.label,
              items: g.items.map((t) => ({ id: t.id, name: t.name, slug: t.slug }))
            }))}
            currentSlug={role.slug}
            basePath="/ldr"
            indexHref="/ldr"
            indexLabel="All teams &amp; activities"
            heading="Jump to another team or activity"
          />

          {editable && (
            <p className="pub-callout" style={{ marginTop: 0 }}>
              <i className="fa-solid fa-pen" aria-hidden="true" /> You&rsquo;re signed in as this
              team&rsquo;s lead — edits save instantly.
            </p>
          )}

          <LdrContentEditor
            ldrSlug={role.slug}
            contentBlockId={block.id}
            initialTitle={block.title}
            initialDescription={block.description ?? ""}
            initialBoxes={block.boxes}
            canEdit={editable}
          />

          <AnnouncementList
            ldrSlug={role.slug}
            initialAnnouncements={announcementsWithReactions}
            reactionOptions={reactionOptions.map((o) => ({
              id: o.id,
              emoji: o.emoji,
              label: o.label
            }))}
            canEdit={editable}
            canReact={canReact}
          />

          <GuideLinkList ldrSlug={role.slug} initialLinks={guideLinks} canEdit={editable} />
        </div>
      </div>
    </>
  );
}

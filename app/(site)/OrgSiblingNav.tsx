import Link from "next/link";

export type OrgNavItem = { id: string; name: string; slug: string };
export type OrgNavGroup = { label: string; items: OrgNavItem[] };

/**
 * Sibling navigation for a department or LDR page.
 *
 * The old pages had a breadcrumb back to the index and nothing else, so
 * reading two departments meant index -> page -> back -> page. This adds
 * the two moves people actually want: step to the next page in the
 * group, or jump straight to any sibling. The full list is rendered
 * server-side as plain links rather than a JS dropdown so it works
 * before hydration and is crawlable — these are public pages.
 */
export default function OrgSiblingNav({
  groups,
  currentSlug,
  basePath,
  indexHref,
  indexLabel,
  heading
}: {
  groups: OrgNavGroup[];
  currentSlug: string;
  basePath: string;
  indexHref: string;
  indexLabel: string;
  heading: string;
}) {
  // Prev/next follow the same grouped order the index shows, so "next"
  // means what the reader just saw on the index page rather than an
  // alphabetical accident.
  const flat = groups.flatMap((g) => g.items);
  const index = flat.findIndex((i) => i.slug === currentSlug);
  const prev = index > 0 ? flat[index - 1] : null;
  const next = index >= 0 && index < flat.length - 1 ? flat[index + 1] : null;

  return (
    <nav className="org-nav" aria-label={heading}>
      <div className="org-nav__steps">
        {prev ? (
          <Link href={`${basePath}/${prev.slug}`} className="org-nav__step">
            <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            <span>
              <span className="org-nav__steplabel">Previous</span>
              {prev.name}
            </span>
          </Link>
        ) : (
          <span className="org-nav__step org-nav__step--empty" aria-hidden="true" />
        )}

        <Link href={indexHref} className="org-nav__all">
          <i className="fa-solid fa-list" aria-hidden="true" /> {indexLabel}
        </Link>

        {next ? (
          <Link href={`${basePath}/${next.slug}`} className="org-nav__step org-nav__step--next">
            <span>
              <span className="org-nav__steplabel">Next</span>
              {next.name}
            </span>
            <i className="fa-solid fa-arrow-right" aria-hidden="true" />
          </Link>
        ) : (
          <span className="org-nav__step org-nav__step--empty" aria-hidden="true" />
        )}
      </div>

      <details className="org-nav__jump">
        <summary>{heading}</summary>
        <div className="org-nav__groups">
          {groups.map((g) => (
            <div className="org-nav__group" key={g.label}>
              <h2 className="org-nav__grouph">{g.label}</h2>
              <ul className="org-nav__list">
                {g.items.map((item) => {
                  const current = item.slug === currentSlug;
                  return (
                    <li key={item.id}>
                      {current ? (
                        <span className="org-nav__link org-nav__link--current" aria-current="page">
                          {item.name}
                        </span>
                      ) : (
                        <Link href={`${basePath}/${item.slug}`} className="org-nav__link">
                          {item.name}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </nav>
  );
}

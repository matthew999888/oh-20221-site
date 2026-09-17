"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_SECTIONS } from "@/lib/nav";
import { canView } from "@/lib/permissions";

export type DepartmentLink = { name: string; slug: string };

export default function DashboardShell({
  roles,
  name,
  roleLabel,
  departments,
  children
}: {
  roles: string[];
  name: string;
  roleLabel: string;
  departments: DepartmentLink[];
  children: React.ReactNode;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const pathname = usePathname();

  const onDepartmentPage = pathname?.startsWith("/dashboard/departments/") ?? false;

  // Open when you are on a department page, so the sidebar shows where
  // you are rather than collapsing your own location out of sight.
  const [deptOpen, setDeptOpen] = useState(onDepartmentPage);

  return (
    <div className={`dash-shell${navOpen ? " nav-open" : ""}`}>
      <nav className="dash-sidebar" aria-label="Dashboard navigation">
        <div className="dash-sidebar__brand">
          <span className="dash-sidebar__brand-id">OH-20221</span>
          <span className="dash-sidebar__brand-name">AFJROTC</span>
        </div>

        {NAV_SECTIONS.map((section) => {
          const visibleItems = section.items.filter((item) => canView(roles, item.page));
          if (visibleItems.length === 0) return null;

          return (
            <div className="dash-sidebar__section" key={section.label}>
              <p className="dash-sidebar__section-label">{section.label}</p>
              <ul>
                {visibleItems.map((item) => {
                  const active = pathname === item.href || pathname?.startsWith(item.href + "/");
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={`dash-sidebar__link${active ? " is-active" : ""}`}
                        onClick={() => setNavOpen(false)}
                      >
                        <i className={item.icon} aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {/* Departments are a dropdown rather than a flat list: there are
            a dozen of them, and spelled out they would be longer than
            every other nav section combined. */}
        {departments.length > 0 && (
          <div className="dash-sidebar__section">
            <p className="dash-sidebar__section-label">Org Pages</p>
            <ul>
              <li>
                <button
                  type="button"
                  className={`dash-sidebar__link dash-sidebar__disclosure${onDepartmentPage ? " is-active" : ""}`}
                  aria-expanded={deptOpen}
                  onClick={() => setDeptOpen((v) => !v)}
                >
                  <i className="fa-solid fa-sitemap" aria-hidden="true" />
                  <span>Departments</span>
                  <i
                    className={`fa-solid fa-chevron-${deptOpen ? "up" : "down"} dash-sidebar__chevron`}
                    aria-hidden="true"
                  />
                </button>

                {deptOpen && (
                  <ul className="dash-sidebar__sublist">
                    {departments.map((dept) => {
                      const href = `/dashboard/departments/${dept.slug}`;
                      return (
                        <li key={dept.slug}>
                          <Link
                            href={href}
                            className={`dash-sidebar__sublink${pathname === href ? " is-active" : ""}`}
                            onClick={() => setNavOpen(false)}
                          >
                            {dept.name}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            </ul>
          </div>
        )}

        <div className="dash-sidebar__footer">
          <Link href="/" className="dash-sidebar__link">
            <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            <span>Back to public site</span>
          </Link>
        </div>
      </nav>

      <div className="dash-backdrop" onClick={() => setNavOpen(false)} />

      <div className="dash-main">
        <header className="dash-header">
          <button
            className="dash-header__menu-toggle"
            aria-label="Toggle navigation"
            onClick={() => setNavOpen((v) => !v)}
          >
            <i className="fa-solid fa-bars" />
          </button>
          <div className="dash-header__spacer" />
          <div className="dash-header__user">
            <div className="dash-header__user-info">
              <span className="dash-header__user-name">{name}</span>
              <span className="dash-header__user-role">{roleLabel}</span>
            </div>
            <button className="btn-small" onClick={() => signOut({ callbackUrl: "/" })}>
              <i className="fa-solid fa-right-from-bracket" /> Sign out
            </button>
          </div>
        </header>

        <main className="dash-content">{children}</main>
      </div>
    </div>
  );
}

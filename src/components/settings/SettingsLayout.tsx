import { useRef, type KeyboardEvent, type ReactNode } from "react";
import type { ThemeId } from "../../data/themes";
import "../../styles/settings.css";

export interface SettingsSectionDef<T extends string> { id: T; label: string }

/**
 * The Settings page frame: heading, an in-page list of sections on the left and the chosen section on the right.
 * Painted in the previewed theme (`.settings-theme-preview`) so theme choices show here before they are saved.
 */
export function SettingsLayout<T extends string>({ theme, sub, sections, section, onSection, banners, children, footer }: {
  theme: ThemeId;
  sub: string;
  sections: SettingsSectionDef<T>[];
  section: T;
  onSection: (section: T) => void;
  banners?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const navRef = useRef<HTMLElement>(null);
  const current = sections.find((item) => item.id === section) ?? sections[0];
  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    const next = event.key === "Home" ? 0 : event.key === "End" ? sections.length - 1 : step ? (index + step + sections.length) % sections.length : -1;
    if (next < 0) return;
    event.preventDefault();
    onSection(sections[next].id);
    navRef.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };
  return (
    <div className="settings-page settings-theme-preview" data-theme={theme}>
      <header className="st-head">
        <h1>Settings</h1>
        <p>{sub}</p>
      </header>
      <div className="st-layout">
        <nav className="st-nav" aria-label="Settings sections" ref={navRef}>
          {sections.map((item, index) => (
            <button key={item.id} type="button" aria-current={item.id === section ? "true" : undefined}
              onClick={() => onSection(item.id)} onKeyDown={(event) => onKey(event, index)}>
              {item.label}
            </button>
          ))}
        </nav>
        <section className="st-panel" aria-labelledby="st-section-title">
          <h2 id="st-section-title" className="sr">{current.label}</h2>
          {banners && <div className="st-banners">{banners}</div>}
          <div key={section} className="st-fade">{children}</div>
        </section>
      </div>
      {footer}
    </div>
  );
}

/** Placeholder rows while settings load. */
export function SettingsSkeleton() {
  return <div className="st-skeleton" role="status" aria-label="Loading settings">
    {[0, 1, 2, 3].map((row) => <div key={row}><i /><i /></div>)}
  </div>;
}

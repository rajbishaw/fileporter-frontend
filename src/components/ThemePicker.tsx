import { DEFAULT_THEME, THEMES, type ThemeId } from "../data/themes";
import { cx } from "../lib/cx";

export function ThemePicker({ value, onChange, disabled = false }: { value: ThemeId; onChange: (theme: ThemeId) => void; disabled?: boolean }) {
  return (
      <div className="card col-span-2 themes-card">
        <b>Themes</b>
        <p className="small muted mb-0">
          Preview a theme here. Save changes to apply it throughout the app.
        </p>
        <div className="themes" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => {
            const on = value === t.id;
            const { bg, ink, muted, acc, onacc, swatches } = t.preview;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                className={cx("themec", on && "sel")}
                style={{ background: bg }}
                onClick={() => onChange(t.id)}
              >
                <div className="sw">
                  {swatches.map((c) => (
                    <i key={c} style={{ background: c }}></i>
                  ))}
                </div>
                <div className="nm" style={{ color: ink }}>
                  {t.name}
                </div>
                <div className="sub" style={{ color: muted }}>
                  {t.tags}
                </div>
                <div className="theme-status">
                  {on ? (
                    <span className="tag" style={{ background: acc, color: onacc }}>
                      Selected
                    </span>
                  ) : (
                    t.id === DEFAULT_THEME && (
                      <span className="tag" style={{ color: muted, border: `1px solid ${muted}55` }}>
                        Default
                      </span>
                    )
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
  );
}

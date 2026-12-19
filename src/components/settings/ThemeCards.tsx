import { useRef, type CSSProperties, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { DEFAULT_THEME, THEMES, type ThemeId } from "../../data/themes";

/**
 * The seven themes as preview cards, each painted in its own colours.
 * A radio group: Tab reaches the chosen card, arrow keys move the choice.
 */
export function ThemeCards({ value, onChange, disabled = false }: { value: ThemeId; onChange: (theme: ThemeId) => void; disabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + THEMES.length) % THEMES.length;
    onChange(THEMES[next].id);
    ref.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };
  return (
    <div className="st-themes" role="radiogroup" aria-label="Theme" ref={ref}>
      {THEMES.map((theme, index) => {
        const on = value === theme.id;
        const { bg, ink, muted, acc } = theme.preview;
        const style = { "--tbg": bg, "--tink": ink, "--tmut": muted, "--tacc": acc } as CSSProperties;
        return (
          <button key={theme.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} disabled={disabled}
            className="st-theme" style={style} onClick={() => onChange(theme.id)} onKeyDown={(event) => onKey(event, index)}>
            <span className="sw" aria-hidden="true">
              <i style={{ background: acc }} />
              <i style={{ background: ink, opacity: 0.5 }} />
              <i style={{ background: muted, opacity: 0.25 }} />
            </span>
            <b>{theme.name}{on && <Check size={14} aria-hidden="true" />}</b>
            <small>{theme.tags}{theme.id === DEFAULT_THEME && " · Default"}</small>
          </button>
        );
      })}
    </div>
  );
}

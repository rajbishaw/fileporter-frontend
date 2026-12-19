import { ChevronDown, ChevronRight } from "lucide-react";
import type { SampleApp } from "../../data/apps";
import { cx } from "../../lib/cx";
import { fmt, sum } from "../../lib/format";
import { AppIcon, Check, lastUsedText } from "./parts";

interface Props {
  app: SampleApp;
  selected: boolean;
  open: boolean;
  chk: Record<string, boolean>;
  onToggleOpen: () => void;
  onToggleSelect: () => void;
  onToggleFile: (key: string) => void;
}

export const removesOf = (app: SampleApp, chk: Record<string, boolean>) => app.files.filter((f) => chk[f.key]);
export const reviewOf = (app: SampleApp, chk: Record<string, boolean>) => app.files.filter((f) => !f.ready && !chk[f.key]);

export function AppRow({ app, selected, open, chk, onToggleOpen, onToggleSelect, onToggleFile }: Props) {
  const filesId = `apps-files-${app.id}`;
  const removes = sum(removesOf(app, chk));
  const review = sum(reviewOf(app, chk));
  return (
    <li className={cx("apps-item", selected && "sel", open && "open")}>
      <div className="apps-row">
        <button type="button" className="apps-row-main" aria-expanded={open} aria-controls={filesId} onClick={onToggleOpen}>
          <AppIcon name={app.name} color={app.color} />
          <span className="apps-row-text">
            <b>{app.name}</b>
            <span>
              {app.version} · {fmt(app.size)} · {lastUsedText(app.usedDaysAgo)}
              {app.running && <> · <span className="apps-open-now">open now</span></>}
            </span>
          </span>
          {selected && (
            <span className="apps-row-sum">
              Removes {fmt(removes)}{review > 0 && ` · ${fmt(review)} more to review`}
            </span>
          )}
          <span className="apps-chev" aria-hidden="true">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</span>
          <span className="sr">{open ? "Hide files" : "Show files"}</span>
        </button>
        <Check checked={selected} label={`Select ${app.name}`} onChange={onToggleSelect} />
      </div>
      {open && (
        <div className="apps-files" id={filesId}>
          <p className="apps-files-label">{selected ? "Ready to remove" : "Files that would be removed"}</p>
          <ul>
            {app.files.map((f) => (
              <li key={f.key} className={cx("apps-file", selected && !chk[f.key] && "off")}>
                {selected
                  ? <Check checked={!!chk[f.key]} label={`Include ${f.kind} of ${app.name}`} onChange={() => onToggleFile(f.key)} />
                  : <span className="apps-check-spacer" aria-hidden="true" />}
                <b className="apps-file-kind">{f.kind}</b>
                <span className="apps-file-path" title={f.path}>{f.path}</span>
                {!f.ready && <span className="apps-review">Review first</span>}
                <span className="apps-file-size">{fmt(f.size)}</span>
              </li>
            ))}
          </ul>
          {!selected && <p className="apps-files-hint">Select {app.name} to choose what to remove.</p>}
        </div>
      )}
    </li>
  );
}

import { useMemo, useState, type ReactNode } from "react";
import { api } from "../backend/api";
import { createThumbnailLoader, fileDate, fileType, type BrowseFile, type FileViewSize } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import { FilePreview, FileViewSelector, useFileViewSize } from "./FileVisuals";

export interface FileListItem {
  file: BrowseFile;
  folder?: boolean;
  sizeUnavailable?: boolean;
  selected?: boolean;
  selectionDisabled?: boolean;
  onSelect?: (selected: boolean) => void;
  collapsePath?: boolean;
  description?: ReactNode;
  actions?: ReactNode;
}

export function FileListView({ items, revision, selector = true, load }: {
  items: FileListItem[];
  revision: string;
  selector?: boolean;
  load?: (id: string) => Promise<string | null>;
}) {
  const [size, setSize] = useFileViewSize();
  const localLoader = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [revision]);
  return <>
    {selector && <FileViewSelector size={size} onChange={setSize} />}
    <FileListCards items={items} size={size} load={load ?? localLoader} />
  </>;
}

function FileListCards({ items, size, load }: { items: FileListItem[]; size: FileViewSize; load: (id: string) => Promise<string | null> }) {
  return <div key={size} className={`file-grid file-grid-${size} file-list-cards file-grid-anim`}>
    {items.map((item) => <FileListCard key={item.file.id} item={item} size={size} load={load} />)}
  </div>;
}

function FileListCard({ item, size, load }: { item: FileListItem; size: FileViewSize; load: (id: string) => Promise<string | null> }) {
  const [expanded, setExpanded] = useState(false);
  const { file, folder, sizeUnavailable, selected, selectionDisabled, onSelect, collapsePath, description, actions } = item;
  const compactPath = size === "small" && !!file.path && !!collapsePath;
  const compactActions = size === "small" && !!actions;
  const hasMore = compactPath || compactActions;
  return <div className={`file-card${selected ? " selected" : ""}${onSelect ? " selectable" : ""}`}>
    <FilePreview file={file} folder={folder} load={load} />
    <div className={`file-card-body${hasMore ? " has-more" : ""}`}>
      {onSelect ? <label className="file-name file-select" title={file.name}>
        <input type="checkbox" checked={!!selected} disabled={selectionDisabled} onChange={(event) => onSelect(event.target.checked)} />
        <strong>{file.name}</strong>
      </label> : <strong className="file-name" title={file.name}>{file.name}</strong>}
      <span className="file-card-type small muted">{folder ? "Folder" : fileType(file.name)}</span>
      <span className="file-card-size small muted">{sizeUnavailable ? "Size unavailable" : fmt(file.size)}</span>
      <span className="file-card-date small muted">{file.modifiedAt === undefined ? "" : fileDate(file.modifiedAt)}</span>
      {hasMore && <button type="button" className="file-card-more" aria-label={`Details for ${file.name}`} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>Details</button>}
      {file.path && (!compactPath || expanded) && <span className="file-card-extra path">{file.path}</span>}
      {description && <div className="file-card-extra small muted">{description}</div>}
      {actions && (!compactActions || expanded) && <div className="file-card-extra row">{actions}</div>}
    </div>
  </div>;
}

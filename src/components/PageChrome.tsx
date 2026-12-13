import { PAGES } from "../pages";
import { useApp } from "../state/AppContext";

export function PageHeader() {
  const { state } = useApp();
  const p = PAGES[state.page];
  return (
    <div className="phead">
      <div>
        <h1>{p.title}</h1>
        <p>{p.sub}</p>
      </div>
    </div>
  );
}

import { Fragment } from "react";
import { isDesktop } from "../backend/call";
import { SAMPLE_DUPLICATES, SAMPLE_RULES } from "../config";
import { PAGES } from "../pages";
import { useApp } from "../state/AppContext";
import { FutureChip } from "./ui";

export function PageHeader() {
  const { state } = useApp();
  const p = PAGES[state.page];
  const Head = p.Head;
  return (
    <div className="phead">
      <div>
        <h1>
          {p.title} {p.future && <FutureChip />}{" "}
          {state.mode === "development" && !isDesktop() && ((state.page === "duplicates" && SAMPLE_DUPLICATES) || (state.page === "rules" && SAMPLE_RULES)) && (
            <span className="chip warn">Sample data · no files changed</span>
          )}
        </h1>
        <p>{p.sub}</p>
      </div>
      <span className="sp"></span>
      {state.mode === "development" && !isDesktop() && Head && <Head />}
    </div>
  );
}

export function SpecPanel() {
  const { state } = useApp();
  const p = PAGES[state.page];
  const s = p.spec;
  return (
    <aside className="spec" aria-label="About this screen">
      <h2>About this screen</h2>
      <p className="mt-0 mb-1.5">
        <b>{p.title}</b> {p.future && <FutureChip />}
      </p>
      <p className="muted m-0">{s.purpose}</p>
      <h3>What’s available here</h3>
      <ul>
        {s.avail.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
      {s.flow && (
        <>
          <h3>User flow (from plan §9)</h3>
          <div className="flow">
            {s.flow.map((x, i) => (
              <Fragment key={x}>
                {i > 0 && <em>→</em>}
                <span>{x}</span>
              </Fragment>
            ))}
          </div>
        </>
      )}
      {s.states && (
        <>
          <h3>States to design & test</h3>
          <div className="flow">
            {s.states.map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
        </>
      )}
      {s.cmds.length > 0 && (
        <>
          <h3>Backend contract (Developer 1)</h3>
          <ul>
            {s.cmds.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ul>
          <p className="small muted">
            Names are placeholders until agreed in <code>/docs/contracts</code>.
          </p>
        </>
      )}
    </aside>
  );
}

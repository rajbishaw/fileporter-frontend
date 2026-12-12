import { useApp } from "../state/AppContext";
import { useActions } from "../state/useActions";

export function PairDialog({ id, code }: { id: string; code: string }) {
  const { state } = useApp();
  const { pairEnd } = useActions();
  const name = state.devices.find((x) => x.id === id)!.name;

  return (
    <>
      <div className="mh">
        <div className="text-[24px]">🔗</div>
        <div>
          <h2>Pair with {name}</h2>
        </div>
      </div>
      <div className="mb">
        Check that this code also appears on <b>{name}</b>. Only approve if they match.
        <div className="code">
          {code.slice(0, 3)} {code.slice(3)}
        </div>
        <div className="row small">
          <span className="spin"></span> Waiting for the other computer to approve… (times out in 60 s)
        </div>
      </div>
      <div className="mf">
        <button className="btn" onClick={() => pairEnd(id, "failed")}>
          Cancel
        </button>
        <button className="btn" title="demo" onClick={() => pairEnd(id, "failed")}>
          {state.mode === "development" ? "Simulate: they decline" : "Decline"}
        </button>
        <button className="btn pri" data-focus onClick={() => pairEnd(id, "trusted")}>
          {state.mode === "development" ? "Simulate: they approve" : "Approve"}
        </button>
      </div>
    </>
  );
}

export function ForgetDeviceDialog({ id }: { id: string }) {
  const { state, update, closeModal } = useApp();
  const name = state.devices.find((x) => x.id === id)!.name;

  const forget = () => {
    update((s) => {
      s.devices.find((x) => x.id === id)!.state = "new";
    });
    closeModal();
  };

  return (
    <>
      <div className="mh">
        <h2>Forget {name}?</h2>
      </div>
      <div className="mb">You’ll need to pair again before sending or receiving files with this computer.</div>
      <div className="mf">
        <button className="btn" onClick={closeModal}>
          Cancel
        </button>
        <button className="btn dan" onClick={forget}>
          Forget
        </button>
      </div>
    </>
  );
}

export function IncomingPairDialog() {
  const { closeModal, toast } = useApp();
  const { pairEnd } = useActions();

  return (
    <>
      <div className="mh">
        <div className="text-[24px]">📲</div>
        <div>
          <h2>Studio iMac wants to pair</h2>
        </div>
      </div>
      <div className="mb">
        Only approve if you started this on the other computer and the code matches.
        <div className="code">482 913</div>
      </div>
      <div className="mf">
        <button
          className="btn"
          onClick={() => {
            closeModal();
            toast("Pairing request declined");
          }}
        >
          Decline
        </button>
        <button className="btn pri" data-focus onClick={() => pairEnd("d4", "trusted")}>
          Codes match – Approve
        </button>
      </div>
    </>
  );
}

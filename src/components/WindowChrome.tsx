import logo from "../assets/logo.png";
import { useApp } from "../state/AppContext";

export function WindowChrome() {
  const { state } = useApp();

  if (state.plat === "mac") {
    return (
      <div className="chrome">
        <div className="lights">
          <i></i>
          <i></i>
          <i></i>
        </div>
      </div>
    );
  }

  return (
    <div className="chrome">
      <div className="w-[110px] text-[12px] text-ink2 flex items-center gap-[5px]">
        <img src={logo} alt="" className="w-[14px] h-[14px]" />
        FilePorter
      </div>
      <div className="title"></div>
      <div className="winctl">
        <span>—</span>
        <span>☐</span>
        <span>✕</span>
      </div>
    </div>
  );
}

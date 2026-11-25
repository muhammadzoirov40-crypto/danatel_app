import "./micro.css";

export interface ConnectingProps {
  state?: "connecting" | "connected" | "offline";
  label?: string;
}

/** 37 — Wifi bars animate while connecting, stay solid when connected. */
export function Connecting({ state = "connecting", label = "Connection" }: ConnectingProps) {
  const text = state === "connecting" ? "Connecting" : state === "connected" ? "Connected" : "Offline";
  return (
    <span role="status" aria-label={`${label}: ${text}`} className="mic-connecting" data-state={state}>
      <i aria-hidden /><i aria-hidden /><i aria-hidden />
      <span className="mic-sr">{text}</span>
    </span>
  );
}
export default Connecting;

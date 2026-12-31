import "../styles/donatshop-animations.css";

export type DonatshopAnimationName = "sweep" | "wave" | "count" | "coin" | "search" | "truck";

interface Props {
  name: DonatshopAnimationName;
  size?: number;
  className?: string;
  label?: string;
}

/** Аниматсияҳои хурди ҳолатӣ дар интерфейс. Нақша ва рангҳо аз тарҳи Donatshop мебошанд. */
export default function DonatshopAnimation({ name, size = 40, className = "", label }: Props) {
  const common = {
    className: `ds ds-${name}${className ? ` ${className}` : ""}`,
    viewBox: "0 0 40 40",
    width: size,
    height: size,
    role: label ? "img" : undefined,
    "aria-label": label,
    "aria-hidden": label ? undefined : true,
  } as const;

  if (name === "sweep") {
    return <svg {...common}><circle cx="20" cy="20" r="14" pathLength={100} /></svg>;
  }
  if (name === "wave") {
    return <svg {...common}>
      <circle cx="8" cy="22" r="4" stroke="none" />
      <circle cx="20" cy="22" r="4" stroke="none" />
      <circle cx="32" cy="22" r="4" stroke="none" />
    </svg>;
  }
  if (name === "count") {
    return <svg {...common}>
      <circle className="f" cx="20" cy="20" r="9" pathLength={100} />
      <circle className="r" cx="20" cy="20" r="15" />
    </svg>;
  }
  if (name === "coin") {
    return <svg {...common}><g><circle cx="20" cy="20" r="15" /><text x="20" y="26" stroke="none">$</text></g></svg>;
  }
  if (name === "search") {
    return <svg {...common}><g><circle cx="17" cy="17" r="10" /><path d="M25 25l8 8" /></g></svg>;
  }
  return <svg {...common}>
    <path className="s" d="M2 17h6M3 23h5" />
    <g className="t">
      <path className="b" d="M11 27V11h15v16zM26 17h6l5 6v4H26" />
      <circle className="w" cx="16" cy="29" r="3" />
      <circle className="w" cx="31" cy="29" r="3" />
    </g>
  </svg>;
}

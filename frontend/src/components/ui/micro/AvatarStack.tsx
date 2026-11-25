import "./micro.css";

export interface Avatar {
  initials?: string;
  color?: string;
  src?: string;
  label?: string;
}

export interface AvatarStackProps {
  avatars: Avatar[];
  max?: number;
  label?: string;
}

/** 25 — Overlapping avatars that spread on hover/focus. */
export function AvatarStack({ avatars, max = 4, label = "Members" }: AvatarStackProps) {
  const shown = avatars.slice(0, max);
  return (
    <div className="mic-avatars" role="group" aria-label={label} tabIndex={0}>
      {shown.map((a, i) => (
        <span
          key={i}
          className="mic-avatar"
          title={a.label ?? a.initials}
          style={{ background: a.color ?? ["#8b5cf6", "#2e90fa", "#ec4899", "#12b76a"][i % 4] }}
        >
          {a.src ? <img src={a.src} alt={a.label ?? `Avatar ${i + 1}`} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} /> : (a.initials ?? String(i + 1))}
        </span>
      ))}
      {avatars.length > max && <span className="mic-avatar" aria-label={`+${avatars.length - max} more`}>+{avatars.length - max}</span>}
    </div>
  );
}
export default AvatarStack;

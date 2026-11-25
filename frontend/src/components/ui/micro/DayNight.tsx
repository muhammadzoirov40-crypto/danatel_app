import "./micro.css";

export interface DayNightProps {
  theme?: "light" | "dark";
  onToggle?: (theme: "light" | "dark") => void;
  label?: string;
}

/** 41 — Sun/moon toggle with rotation. Wire theme/onToggle to a theme hook
 *  (e.g. `useApp().theme` / `toggleTheme` in this app). */
export function DayNight({ theme = "light", onToggle, label = "Theme" }: DayNightProps) {
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      className="mic-daynight"
      data-theme={theme}
      role="switch"
      aria-checked={isDark}
      aria-label={label}
      onClick={() => onToggle?.(isDark ? "light" : "dark")}
    >
      <span className="mic-daynight-orb" aria-hidden>{isDark ? "☾" : "☀"}</span>
      <span className="mic-daynight-star" style={{ top: 8, left: 40 }} aria-hidden />
      <span className="mic-daynight-star" style={{ top: 18, left: 46 }} aria-hidden />
      <span className="mic-daynight-star" style={{ top: 24, left: 36 }} aria-hidden />
    </button>
  );
}
export default DayNight;

import { useState } from "react";
import "./micro.css";

export interface OpenFolderProps {
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  label?: string;
}

/** 09 — Folder lid opens on click (also works with keyboard). */
export function OpenFolder({ open, defaultOpen = false, onToggle, label = "Open folder" }: OpenFolderProps) {
  const [internal, setInternal] = useState(defaultOpen);
  const isOpen = open ?? internal;
  return (
    <button
      type="button"
      className="mic-folder"
      data-open={isOpen}
      aria-expanded={isOpen}
      aria-label={label}
      onClick={() => {
        const next = !isOpen;
        setInternal(next);
        onToggle?.(next);
      }}
    >
      <span className="mic-folder-body" aria-hidden />
      <span className="mic-folder-lid" aria-hidden />
    </button>
  );
}
export default OpenFolder;

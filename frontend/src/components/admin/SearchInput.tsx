import { Search, X } from "lucide-react";

export default function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  clearLabel,
  onClear,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  clearLabel: string;
  onClear?: () => void;
}) {
  const clear = onClear ?? (() => onChange(""));
  return (
    <div className="ad-search ad-search--clearable">
      <Search className="ad-search__icon" size={18} strokeWidth={2} aria-hidden="true" />
      <input
        type="search"
        className="input ad-search__input"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {value ? (
        <button type="button" className="ad-search__clear" onClick={clear} aria-label={clearLabel}>
          <X size={17} strokeWidth={2} />
        </button>
      ) : null}
    </div>
  );
}

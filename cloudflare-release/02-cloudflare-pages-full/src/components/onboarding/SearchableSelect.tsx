import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  secondary?: string;
  searchKeywords?: string;
}

interface SearchableSelectProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  required?: boolean;
  error?: string;
  disabled?: boolean;
}

export function SearchableSelect({
  id,
  label,
  placeholder,
  value,
  options,
  onChange,
  required,
  error,
  disabled,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.secondary ?? ''} ${opt.searchKeywords ?? ''} ${opt.value}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      setQuery('');
    }
  }, [open]);

  return (
    <div ref={wrapperRef} className="relative space-y-1.5">
      <label
        htmlFor={id}
        className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
      >
        {label}
        {required && <span className="text-[#DC2626] ml-1">*</span>}
      </label>

      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full h-11 px-3.5 rounded-md border text-left text-sm flex items-center justify-between gap-2 transition-colors bg-white disabled:bg-[#F4F6F8] disabled:text-[#667085] ${
          error
            ? 'border-[#DC2626] focus-visible:outline-2 focus-visible:outline-[#DC2626]'
            : open
              ? 'border-[#2457A7] ring-2 ring-[#2457A7]/15'
              : 'border-[#D0D7DE] hover:border-[#2457A7]/60'
        }`}
      >
        <span className={selected ? 'text-[#202A35] truncate' : 'text-[#667085] truncate'}>
          {selected
            ? selected.secondary
              ? `${selected.label} (${selected.secondary})`
              : selected.label
            : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#667085] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-[#E2E7ED] rounded-md shadow-xl overflow-hidden">
          <div className="p-2 border-b border-[#E2E7ED] bg-[#F4F6F8]">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#667085] absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search..."
                className="w-full h-9 pl-8 pr-3 rounded border border-[#D0D7DE] bg-white text-sm text-[#202A35] placeholder:text-[#667085] focus:outline-none focus:border-[#2457A7]"
              />
            </div>
          </div>

          <ul
            role="listbox"
            className="max-h-60 overflow-y-auto divide-y divide-[#F4F6F8]"
          >
            {filtered.length === 0 ? (
              <li className="px-3.5 py-3 text-xs text-[#667085]">No matches found.</li>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <li key={opt.value}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-[#102B50]/5 text-[#102B50] font-semibold'
                          : 'text-[#202A35] hover:bg-[#F4F6F8]'
                      }`}
                    >
                      <span className="truncate">
                        {opt.label}
                        {opt.secondary && (
                          <span className="ml-2 text-xs text-[#667085] font-mono">
                            {opt.secondary}
                          </span>
                        )}
                      </span>
                      {isSelected && (
                        <Check className="w-4 h-4 text-[#2457A7] shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {error && <p className="text-xs text-[#DC2626]">{error}</p>}
    </div>
  );
}

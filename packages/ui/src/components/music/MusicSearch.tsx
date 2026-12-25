import { Search } from 'lucide-react';

/** The search of the Music page: a translucent pill. */
export function MusicSearch({ label, placeholder, value, disabled = false, onChange }: { label: string; placeholder: string; value: string; disabled?: boolean; onChange: (value: string) => void }) {
  return (
    <search className="flex w-[min(395px,50%)] min-w-0 @max-music-phone/music:w-auto @max-music-phone/music:flex-1">
      <label className="flex h-[42px] w-full min-w-0 items-center gap-2.5 rounded-3xl border border-[#ffffff25] bg-[#1515183b] px-4 text-[#d4d4da] focus-within:border-music-focus @max-music-phone/music:h-[38px] @max-music-phone/music:px-[13px]">
        <Search aria-hidden="true" strokeWidth={1.8} className="size-[21px] shrink-0" />
        <input
          type="search"
          aria-label={label}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          // 16 px under a finger: iOS zooms the page into a smaller field.
          className="w-full min-w-0 bg-transparent text-sm text-primary pointer-coarse:text-base outline-none placeholder:text-[#d4d4da] disabled:cursor-not-allowed"
        />
      </label>
    </search>
  );
}

'use client';

import { COUNTRIES } from '@/lib/countries';
import { Field, Select } from '@/components/ui';

export function CountrySelect({
  label,
  hint,
  value,
  onChange,
  emptyLabel = 'Not decided yet',
  id,
  disabled,
}: {
  label?: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  emptyLabel?: string;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        <option value="">{emptyLabel}</option>
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function CountryMultiSelect({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label?: string;
  hint?: string;
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) {
  const available = COUNTRIES.filter((c) => !value.includes(c.code));
  return (
    <Field label={label} hint={hint}>
      {value.length ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {value.map((code) => {
            const c = COUNTRIES.find((x) => x.code === code);
            return (
              <span key={code} className="chip border-azure-400/25 bg-azure-500/10 text-azure-100">
                {c?.name ?? code}
                {!disabled ? (
                  <button
                    type="button"
                    aria-label={`Remove ${c?.name ?? code}`}
                    className="ml-1 rounded p-0.5 text-mist-300 hover:bg-white/10 hover:text-white"
                    onClick={() => onChange(value.filter((x) => x !== code))}
                  >
                    ×
                  </button>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
      <Select
        aria-label={label ? `${label} — add country` : 'Add country'}
        value=""
        disabled={disabled || !available.length}
        onChange={(e) => {
          const code = e.target.value;
          if (code && !value.includes(code)) onChange([...value, code]);
        }}
      >
        <option value="">Add a country…</option>
        {available.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

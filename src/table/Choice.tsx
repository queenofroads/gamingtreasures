import { useId, useState } from 'preact/hooks';
import { getSetting, setSetting } from '../lib/storage';

type Value = string | number;

/** What was last chosen, or `fallback` when that was nothing or something not allowed. */
export function readChoice<T extends Value>(key: string, allowed: readonly T[], fallback: T): T {
  const stored = getSetting<unknown>(key, fallback);
  return allowed.find((value) => value === stored) ?? fallback;
}

/** A choice that is kept on the device. Setting it stores it at once. */
export function useChoice<T extends Value>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const [value, setValue] = useState(() => readChoice(key, allowed, fallback));
  const choose = (next: T) => {
    setSetting(key, next);
    setValue(next);
  };
  return [value, choose];
}

interface Props<T extends Value> {
  legend: string;
  /** `note` is a line of explanation. */
  options: readonly { value: T; label: string; note: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** A set of radio cards. */
export default function Choice<T extends Value>({ legend, options, value, onChange }: Props<T>) {
  const name = useId();
  return (
    <fieldset class="choice">
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>
            <strong>{option.label}</strong>
            {option.note}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

import type { CSSProperties, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export function Spinner({ size = 16, className = '' }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`spin ${className}`} aria-hidden="true" />;
}

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  hideLabel?: boolean;
}

export function Switch({ checked, onChange, disabled, label, hideLabel }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={`switch ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch__track">
        <span className="switch__thumb" />
      </span>
      {!hideLabel && <span className="switch__label">{label}</span>}
    </button>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  formatValue?: (value: number) => string;
  hint?: string;
  className?: string;
  style?: CSSProperties;
  minLabel?: string;
  maxLabel?: string;
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled,
  formatValue,
  hint,
  className = '',
  style,
  minLabel,
  maxLabel,
}: SliderProps) {
  const percent = max === min ? 0 : ((value - min) / (max - min)) * 100;
  return (
    <div className={`slider ${disabled ? 'is-disabled' : ''} ${className}`} style={style}>
      <div className="slider__top">
        <label className="slider__label">{label}</label>
        <span className="slider__value">{formatValue ? formatValue(value) : value}</span>
      </div>
      <input
        type="range"
        className="slider__input"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--fill': `${percent}%` } as CSSProperties}
      />
      {(minLabel || maxLabel) && (
        <div className="slider__ends">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}
      {hint && <p className="slider__hint">{hint}</p>}
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  subtitle: ReactNode;
  actions?: ReactNode;
  eyebrow?: string;
}

export function PageHeader({ title, subtitle, actions, eyebrow }: PageHeaderProps) {
  return (
    <header className="page-head">
      <div className="page-head__text">
        {eyebrow && <span className="page-head__eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {actions && <div className="page-head__actions">{actions}</div>}
    </header>
  );
}

export function Kbd({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'blue' | 'violet' }) {
  return <kbd className={`kbd kbd--${tone}`}>{children}</kbd>;
}

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  actions?: ReactNode;
  tone?: 'neutral' | 'error' | 'loading';
}

export function EmptyState({ icon, title, description, actions, tone = 'neutral' }: EmptyStateProps) {
  return (
    <div className={`empty empty--${tone}`}>
      <div className="empty__icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {actions && <div className="empty__actions">{actions}</div>}
    </div>
  );
}

export function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'violet' | 'red' }) {
  return <span className={`tag tag--${tone}`}>{children}</span>;
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="info-row">
      <span className="info-row__label">{label}</span>
      <span className="info-row__value">{children}</span>
    </div>
  );
}

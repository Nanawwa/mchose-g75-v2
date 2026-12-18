/**
 * Local macro workbench types. The current firmware exposes VIA dynamic macros
 * (aula_macro.c), but the web driver does not read or write the macro buffer
 * yet; macros here are an on-device-browser prototype persisted in localStorage.
 */
export interface MacroTapStep {
  id: string;
  type: 'tap';
  keycode: number;
}

export interface MacroDelayStep {
  id: string;
  type: 'delay';
  ms: number;
}

export type MacroStep = MacroTapStep | MacroDelayStep;

export interface Macro {
  id: string;
  name: string;
  steps: MacroStep[];
  updatedAt: number;
}

export const MAX_MACROS = 20;
export const MAX_STEPS = 40;
export const MIN_DELAY_MS = 10;
export const MAX_DELAY_MS = 2000;

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyMacro(index: number): Macro {
  return { id: newId(), name: `宏 ${index}`, steps: [], updatedAt: Date.now() };
}

export function macroDurationMs(macro: Macro): number {
  return macro.steps.reduce((sum, s) => sum + (s.type === 'delay' ? s.ms : 40), 0);
}

function isStep(raw: unknown): raw is MacroStep {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string') return false;
  if (r.type === 'delay') return typeof r.ms === 'number' && Number.isFinite(r.ms);
  if (r.type === 'tap') return typeof r.keycode === 'number' && Number.isFinite(r.keycode);
  return false;
}

export function normalizeMacros(raw: unknown): Macro[] {
  if (!Array.isArray(raw)) return [];
  const out: Macro[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.name !== 'string' || !Array.isArray(r.steps)) continue;
    const steps = r.steps.filter(isStep).slice(0, MAX_STEPS).map((s) =>
      s.type === 'delay'
        ? { ...s, ms: Math.max(MIN_DELAY_MS, Math.min(MAX_DELAY_MS, Math.round(s.ms))) }
        : { ...s, keycode: s.keycode & 0xffff },
    );
    out.push({
      id: r.id,
      name: r.name.slice(0, 40) || '未命名宏',
      steps,
      updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
    });
    if (out.length >= MAX_MACROS) break;
  }
  return out;
}

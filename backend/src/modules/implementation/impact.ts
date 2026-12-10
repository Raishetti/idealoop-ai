/**
 * Realised value and attainment (BR-P09). Computed on read, never stored.
 * - SUM metrics: realised = sum of measurements; LATEST: the most recent measurement.
 * - Attainment = (realised − baseline) ÷ (planned − baseline). Because both differences carry the planned
 *   direction, the ratio is direction-aware: a DECREASE metric that falls towards its target scores positively.
 */
export interface MetricInput {
  aggregation: 'SUM' | 'LATEST';
  direction: 'INCREASE' | 'DECREASE';
  baselineValue: number | null;
  plannedValue: number;
  targetDate: string | null;
}

export interface MeasurementInput {
  measuredOn: string;
  actualValue: number;
}

export interface ImpactResult {
  realisedValue: number | null;
  attainmentPct: number | null;
  measurementCount: number;
  lastMeasuredOn: string | null;
  status: 'NOT_MEASURED' | 'OVERDUE_NO_MEASUREMENT' | 'BEHIND' | 'ON_TARGET' | 'EXCEEDED' | 'WRONG_DIRECTION';
  note: string | null;
}

export function computeImpact(m: MetricInput, measurements: MeasurementInput[], today = new Date().toISOString().slice(0, 10)): ImpactResult {
  const sorted = [...measurements].sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
  const last = sorted[sorted.length - 1];
  if (!last) {
    const overdue = !!m.targetDate && m.targetDate < today;
    return { realisedValue: null, attainmentPct: null, measurementCount: 0, lastMeasuredOn: null, status: overdue ? 'OVERDUE_NO_MEASUREMENT' : 'NOT_MEASURED', note: overdue ? 'Target date passed without a measurement.' : null };
  }
  const realised = m.aggregation === 'SUM' ? sorted.reduce((n, x) => n + x.actualValue, 0) : last.actualValue;
  const baseline = m.aggregation === 'SUM' ? 0 : (m.baselineValue ?? null);
  const base = { realisedValue: round(realised), measurementCount: sorted.length, lastMeasuredOn: last.measuredOn };
  if (baseline === null) return { ...base, attainmentPct: null, status: 'BEHIND', note: 'No baseline recorded, so attainment cannot be calculated.' };
  const plannedDelta = m.plannedValue - baseline;
  if (plannedDelta === 0) return { ...base, attainmentPct: null, status: 'ON_TARGET', note: 'Planned value equals the baseline, so attainment is not defined.' };
  // A planned change against the declared direction is a data-entry problem; report it instead of guessing.
  if ((m.direction === 'INCREASE' && plannedDelta < 0) || (m.direction === 'DECREASE' && plannedDelta > 0)) {
    return { ...base, attainmentPct: null, status: 'BEHIND', note: 'The planned value does not match the metric direction.' };
  }
  const pct = round(((realised - baseline) / plannedDelta) * 100);
  const status = pct < 0 ? 'WRONG_DIRECTION' : pct >= 100.0001 ? 'EXCEEDED' : pct >= 99.9999 ? 'ON_TARGET' : 'BEHIND';
  return { ...base, attainmentPct: pct, status, note: null };
}

/** Milestone progress (BR-P04): Σ weight of DONE ÷ Σ weight of non-cancelled, as a percentage. */
export function computeProgress(milestones: { status: string; weight: number }[]): number {
  const active = milestones.filter((m) => m.status !== 'CANCELLED');
  const total = active.reduce((n, m) => n + m.weight, 0);
  if (!total) return 0;
  return round((active.filter((m) => m.status === 'DONE').reduce((n, m) => n + m.weight, 0) / total) * 100);
}

const round = (n: number) => Math.round(n * 100) / 100;

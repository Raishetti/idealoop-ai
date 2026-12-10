import { computeImpact, computeProgress } from './impact';

const latestDown = { aggregation: 'LATEST' as const, direction: 'DECREASE' as const, baselineValue: 5, plannedValue: 1, targetDate: '2027-03-31' };

describe('computeImpact (BR-P09)', () => {
  it('is direction-aware for decreasing metrics (AC-33.1)', () => {
    const r = computeImpact(latestDown, [{ measuredOn: '2027-01-31', actualValue: 2.5 }], '2027-02-01');
    expect(r.realisedValue).toBe(2.5);
    expect(r.attainmentPct).toBe(62.5); // (2.5 − 5) ÷ (1 − 5)
    expect(r.status).toBe('BEHIND');
  });

  it('uses the most recent value for LATEST and the sum for SUM (AC-33.1)', () => {
    const latest = computeImpact(latestDown, [{ measuredOn: '2027-02-28', actualValue: 1 }, { measuredOn: '2027-01-31', actualValue: 3 }], '2027-03-01');
    expect(latest.realisedValue).toBe(1);
    expect(latest.status).toBe('ON_TARGET');
    const sum = computeImpact({ aggregation: 'SUM', direction: 'INCREASE', baselineValue: null, plannedValue: 100000, targetDate: null }, [
      { measuredOn: '2027-01-31', actualValue: 40000 }, { measuredOn: '2027-02-28', actualValue: 70000 },
    ]);
    expect(sum.realisedValue).toBe(110000);
    expect(sum.attainmentPct).toBe(110);
    expect(sum.status).toBe('EXCEEDED');
  });

  it('flags movement in the wrong direction', () => {
    const r = computeImpact(latestDown, [{ measuredOn: '2027-01-31', actualValue: 6 }]);
    expect(r.attainmentPct).toBe(-25);
    expect(r.status).toBe('WRONG_DIRECTION');
  });

  it('never invents attainment without data', () => {
    expect(computeImpact(latestDown, [], '2027-01-01').status).toBe('NOT_MEASURED');
    expect(computeImpact(latestDown, [], '2027-04-01').status).toBe('OVERDUE_NO_MEASUREMENT');
    expect(computeImpact({ ...latestDown, baselineValue: null }, [{ measuredOn: '2027-01-31', actualValue: 2 }]).attainmentPct).toBeNull();
    expect(computeImpact({ ...latestDown, plannedValue: 9 }, [{ measuredOn: '2027-01-31', actualValue: 2 }]).note).toMatch(/direction/);
  });
});

describe('computeProgress (BR-P04)', () => {
  it('weights done milestones and ignores cancelled ones (AC-31.1)', () => {
    expect(computeProgress([{ status: 'DONE', weight: 2 }, { status: 'IN_PROGRESS', weight: 2 }, { status: 'CANCELLED', weight: 6 }])).toBe(50);
    expect(computeProgress([])).toBe(0);
  });
});

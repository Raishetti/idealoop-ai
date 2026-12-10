import { render, screen } from '@testing-library/react';
import { ApiError, errorText } from '@/lib/api';
import { ReportStatusBanner, ScoreWithRange } from './ai';
import { LoopRail, StatusBadge } from './status';

describe('StatusBadge', () => {
  it('pairs every status with a glyph and a text label, not colour alone', () => {
    render(<StatusBadge status="NEEDS_REVISION" />);
    expect(screen.getByText('Needs revision')).toBeInTheDocument();
    expect(screen.getByText('↺')).toBeInTheDocument();
  });
});

describe('LoopRail', () => {
  it('describes the journey in one sentence, including revisions', () => {
    render(<LoopRail status="UNDER_REVIEW" history={[{ toStatus: 'UNDER_REVIEW', createdAt: new Date().toISOString() }]} revisionCount={1} />);
    expect(screen.getByRole('img', { name: /now Under review, revised 1 times/ })).toBeInTheDocument();
  });

  it('ends the journey for terminal outcomes', () => {
    render(<LoopRail status="PARKED" history={[]} revisionCount={0} />);
    expect(screen.getByRole('img', { name: /now Parked/ })).toBeInTheDocument();
  });
});

describe('ScoreWithRange', () => {
  it('never shows a number without evidence', () => {
    render(<ScoreWithRange score={null} />);
    expect(screen.getByText(/Not scored/)).toBeInTheDocument();
  });

  it('shows the range and the provisional label (AC-10.4)', () => {
    render(<ScoreWithRange score={72} low={65} high={80} confidence="MEDIUM" provisional />);
    expect(screen.getByText('72')).toBeInTheDocument();
    expect(screen.getByText(/likely 65–80/)).toBeInTheDocument();
    expect(screen.getByText('Provisional')).toBeInTheDocument();
  });

  it('hides a range that collapses to one value', () => {
    render(<ScoreWithRange score={75} low={75} high={75} confidence="LOW" />);
    expect(screen.queryByText(/likely/)).not.toBeInTheDocument();
  });
});

describe('ReportStatusBanner', () => {
  it('labels heuristic estimates explicitly', () => {
    render(<ReportStatusBanner status="HEURISTIC" />);
    expect(screen.getByText('Heuristic estimate')).toBeInTheDocument();
  });
});

describe('errorText', () => {
  it('adds the first field problem to validation errors', () => {
    const e = new ApiError(400, { code: 'VALIDATION_ERROR', message: 'Some fields are invalid.', details: [{ field: 'title', issue: 'too short' }] });
    expect(errorText(e)).toBe('Some fields are invalid. (title: too short)');
    expect(errorText(new Error('x'))).toBe('Something went wrong. Try again.');
  });
});

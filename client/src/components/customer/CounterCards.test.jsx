import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import CounterCards from './CounterCards';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

const baseCounters = [
  {
    _id: 'c1',
    name: 'Counter 1',
    category: 'Healthcare',
    status: 'ACTIVE',
    waitingCount: 3,
    estimatedWaitMinutes: 15,
    currentServingToken: null,
    queueConfiguration: { minWaitingTime: 5, maxQueueCapacity: 20, estimatedServiceDuration: 15, tokenPrefix: 'Q' },
  },
  {
    _id: 'c2',
    name: 'Counter 2',
    category: 'Finance',
    status: 'INACTIVE',
    waitingCount: 0,
    estimatedWaitMinutes: 0,
    currentServingToken: null,
    queueConfiguration: { minWaitingTime: 0, maxQueueCapacity: 0, estimatedServiceDuration: 10, tokenPrefix: 'F' },
  },
];

describe('CounterCards', () => {
  it('renders active counters as selectable', () => {
    render(<CounterCards counters={baseCounters} />);
    expect(screen.getByText('Counter 1')).toBeInTheDocument();
    expect(screen.getByText('Available')).toBeInTheDocument();
  });

  it('renders inactive counters as Closed for now (not removed)', () => {
    render(<CounterCards counters={baseCounters} />);
    expect(screen.getByText('Counter 2')).toBeInTheDocument();
    expect(screen.getByText('Closed for now')).toBeInTheDocument();
  });

  it('does not allow selecting inactive counters', () => {
    const onSelect = vi.fn();
    render(<CounterCards counters={baseCounters} selectedCounterId={null} onSelectCounter={onSelect} />);
    const counter2 = screen.getByText('Counter 2').closest('button');
    expect(counter2).toBeDisabled();
    fireEvent.click(counter2);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('shows no active counters message when all are inactive', () => {
    render(<CounterCards counters={[baseCounters[1]]} />);
    expect(screen.getByText(/All counters are closed for now/)).toBeInTheDocument();
  });

  it('calls onSelectCounter when active counter clicked', () => {
    const onSelect = vi.fn();
    render(<CounterCards counters={baseCounters} selectedCounterId={null} onSelectCounter={onSelect} />);
    const counter1 = screen.getByText('Counter 1').closest('button');
    fireEvent.click(counter1);
    expect(onSelect).toHaveBeenCalledWith('c1');
  });
});

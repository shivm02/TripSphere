import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SearchHero } from './SearchHero';

describe('SearchHero component (Assessment 01)', () => {
  it('renders search form and validates inverted dates', () => {
    const onSubmit = vi.fn();
    render(
      <SearchHero
        values={{ destination: 'Kyoto', checkIn: '2026-06-15', checkOut: '2026-06-12', rooms: 1, adults: 2 }}
        onChange={() => {}}
        onSubmit={onSubmit}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/at least one night/i);
    expect(screen.getByRole('button', { name: /search stays/i })).toBeDisabled();
  });

  it('submits valid stay parameters', () => {
    const onSubmit = vi.fn();
    render(
      <SearchHero
        values={{ destination: 'Lisbon', checkIn: '2026-06-12', checkOut: '2026-06-15', rooms: 1, adults: 2 }}
        onChange={() => {}}
        onSubmit={onSubmit}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /search stays/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

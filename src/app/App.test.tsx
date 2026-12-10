/// <reference types="@testing-library/jest-dom" />
import { test, expect } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

test('renders lobby screen on initial load', async () => {
  await act(async () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );
  });

  await waitFor(() => {
    expect(screen.getByRole("heading", { name: /^wood and steel$/i })).toBeInTheDocument();
  });
  expect(screen.getByLabelText(/join a game/i)).toBeInTheDocument();
});

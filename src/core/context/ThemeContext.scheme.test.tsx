import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { ThemeProvider } from './ThemeContext';

const stored = { mode: 'light' };
vi.mock('../utils/deviceStorage', () => ({ deviceStorage: { getItem: async () => stored.mode, setItem: async () => undefined } }));

afterEach(() => {
  cleanup();
  document.documentElement.style.colorScheme = '';
});

describe('native controls follow the theme', () => {
  it.each([
    ['light', 'light'],
    ['dark', 'dark'],
    ['highContrast', 'dark'],
  ])('%s draws them %s', async (mode, scheme) => {
    stored.mode = mode;
    render(
      <ThemeProvider>
        <p>page</p>
      </ThemeProvider>
    );
    await waitFor(() => expect(document.documentElement.style.colorScheme).toBe(scheme));
  });
});

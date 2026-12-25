import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import AccessibilityPrefs from './AccessibilityPrefs.jsx';

const updateSelections = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/useOnboardingFlow.jsx', () => ({
  default: () => ({
    hydrated: true,
    updateSelections,
    selections: { accessibility: { motion: 'system', animations: true, textStyle: 'standard', tts: false } },
  }),
}));
vi.mock('../../core/context/ThemeContext', async () => {
  const { themes } = await import('../../core/themes');
  return { useTheme: () => ({ theme: themes.light, mode: 'light', setTheme: vi.fn() }) };
});

afterEach(cleanup);

describe('the motion choice in onboarding', () => {
  it('reducing motion gives "Less motion", with its gentle fades, instead of switching every transition off', async () => {
    const { AccessibilityProvider } = await import('../../core/hooks/useAccessibility');
    render(
      <AccessibilityProvider>
        <AccessibilityPrefs
          data={{ textStyle: 'standard', contrast: 'balanced', motion: 'system', tts: false }}
          onUpdate={vi.fn()}
          t={(key: string) => key}
        />
      </AccessibilityProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'onboarding.accessibility.reducedMotion' }));
    expect(updateSelections).toHaveBeenCalledWith('accessibility', { motion: 'reduced', animations: true });
  });
});

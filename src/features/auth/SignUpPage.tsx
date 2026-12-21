import React from 'react';
import { SignUp } from '@clerk/clerk-react';
import { useTheme } from '../../core/context/ThemeContext';
import AccountFormStatus from './AccountFormStatus';
import AccountIntro from './AccountIntro';
import SignUpLegalLinks from './SignUpLegalLinks';

const SignUpPage: React.FC = () => {
  const { theme } = useTheme();
  return (
    <main
      style={{
        display: 'flex',
        flexDirection: 'column' as const,
        alignItems: 'center',
        gap: `${theme.spacing.md}px`,
        minHeight: '60dvh',
        maxHeight: 'calc(100dvh - 80px)',
        overflowY: 'auto',
        padding: `${theme.spacing.lg}px`,
        paddingBottom: `calc(${theme.spacing.lg}px + env(safe-area-inset-bottom, 0px))`,
        WebkitOverflowScrolling: 'touch' as const,
      }}
    >
      <AccountFormStatus form="sign_up" />
      <AccountIntro />
      <SignUp
        routing="path"
        path={`${import.meta.env.BASE_URL}sign-up`}
        fallbackRedirectUrl={`${import.meta.env.BASE_URL}onboarding`}
        signInUrl={`${import.meta.env.BASE_URL}sign-in`}
      />
      <SignUpLegalLinks />
    </main>
  );
};

export default SignUpPage;

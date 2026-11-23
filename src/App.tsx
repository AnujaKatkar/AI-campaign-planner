import { useEffect, useState } from 'react';
import Landing from '@/pages/Landing';
import AuthPage from '@/pages/AuthPage';
import BriefWizard from '@/pages/BriefWizard';
import CampaignLibrary from '@/pages/CampaignLibrary';
import CampaignWorkspace, { type WorkspaceSource } from '@/pages/CampaignWorkspace';
import HowItWorks from '@/pages/HowItWorks';
import SamplePicker from '@/pages/SamplePicker';
import BrandKit from '@/pages/BrandKit';
import { clearBrandCache, loadBrand } from '@/lib/brand';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { ToastProvider, useToast } from '@/components/Toast';
import { useSession } from '@/hooks/useSession';
import type { SampleId } from '@/lib/sample';
import { openedFromPasswordReset, signOut } from '@/lib/supabase';

type Screen = 'landing' | 'auth' | 'brief' | 'library' | 'campaign' | 'how' | 'samples' | 'brand';

function App() {
  const { session, loading, idleSignedOut } = useSession();
  // A reset-password email link lands here signed in, so go straight to choosing a new password.
  const [resettingPassword, setResettingPassword] = useState(openedFromPasswordReset);
  const [screen, setScreen] = useState<Screen>(openedFromPasswordReset ? 'auth' : 'landing');
  const [previous, setPrevious] = useState<Screen>('landing');
  const [afterAuth, setAfterAuth] = useState<Screen>('library');
  const [source, setSource] = useState<WorkspaceSource | null>(null);
  const [justCreated, setJustCreated] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen]);

  // Signed out (idle, or from another tab) while on a screen that needs an account: go back to the main page.
  const needsAccount = screen === 'library' || screen === 'brand' || (screen === 'campaign' && source?.kind === 'remote');
  useEffect(() => {
    if (!loading && !session && needsAccount) setScreen('landing');
  }, [loading, session, needsAccount]);

  // Load the saved brand once signed in, so the Flaunt check knows the words to avoid.
  const userId = session?.user.id;
  useEffect(() => {
    if (userId) void loadBrand();
    else clearBrandCache();
  }, [userId]);

  function go(next: Screen) {
    setPrevious(screen);
    setScreen(next);
  }

  function requireSignIn(next: Screen) {
    if (session) {
      go(next);
      return;
    }
    setAfterAuth(next);
    go('auth');
  }

  function openCampaign(id: string, created = false) {
    setSource({ kind: 'remote', id, userId: session?.user.id });
    setJustCreated(created);
    go('campaign');
  }

  function openSample(id: SampleId = 'coffee') {
    setSource({ kind: 'sample', id });
    setJustCreated(false);
    go('campaign');
  }

  async function handleSignOut() {
    await signOut();
    go('landing');
  }

  if (loading) {
    return <div className="min-h-screen bg-cream" aria-busy="true" />;
  }

  return (
    <ToastProvider>
      <IdleNotice show={idleSignedOut} />
      <div className="flex min-h-screen flex-col bg-cream text-ink">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-cream">
          Skip to content
        </a>
        <SiteHeader
          signedIn={!!session}
          onHome={() => go('landing')}
          onLibrary={() => requireSignIn('library')}
          onBrand={() => requireSignIn('brand')}
          onSignIn={() => requireSignIn('library')}
          onSignOut={handleSignOut}
        />
        <main id="main" className="flex-1">
          {screen === 'landing' && (
            <Landing signedIn={!!session} onStart={() => go('brief')} onSample={() => go('samples')} onSignIn={() => requireSignIn('library')} />
          )}
          {screen === 'auth' && (
            <AuthPage
              key={resettingPassword ? 'reset' : 'auth'}
              initialMode={resettingPassword ? 'reset' : undefined}
              onAuthed={() => {
                setResettingPassword(false);
                go(afterAuth);
              }}
              onBack={() => {
                setResettingPassword(false);
                go(previous === 'auth' ? 'landing' : previous);
              }}
            />
          )}
          {screen === 'brief' && (
            <BriefWizard
              signedIn={!!session}
              onNeedAuth={() => {
                setAfterAuth('brief');
                go('auth');
              }}
              onCreated={(id) => openCampaign(id, true)}
              onExit={() => go(session ? 'library' : 'landing')}
              onEditBrand={() => go('brand')}
            />
          )}
          {screen === 'library' && <CampaignLibrary onStart={() => go('brief')} onSample={() => go('samples')} onOpen={(id) => openCampaign(id)} />}
          {screen === 'campaign' && source && (
            <CampaignWorkspace
              key={source.kind === 'remote' ? source.id : `sample-${source.id}`}
              source={source}
              celebrateOnOpen={justCreated}
              onBack={() => go(source.kind === 'sample' ? 'landing' : 'library')}
              onHowItWorks={() => go('how')}
              onStartOwn={() => go('brief')}
              onMoreSamples={() => go('samples')}
            />
          )}
          {screen === 'brand' && session && <BrandKit onBack={() => go(previous === 'brand' ? 'library' : previous)} onStart={() => go('brief')} />}
          {screen === 'how' && <HowItWorks onBack={() => go(previous === 'how' ? 'landing' : previous)} onSample={() => openSample('coffee')} />}
          {screen === 'samples' && (
            <SamplePicker onBack={() => go(previous === 'samples' ? 'landing' : previous)} onOpen={(id) => openSample(id)} onStart={() => go('brief')} />
          )}
        </main>
        <SiteFooter onBehindTheBuild={() => go('how')} />
      </div>
    </ToastProvider>
  );
}

function IdleNotice({ show }: { show: boolean }) {
  const toast = useToast();
  useEffect(() => {
    if (show) toast('You were signed out after 30 minutes away. Sign in again to pick up where you left off.');
  }, [show, toast]);
  return null;
}

export default App;

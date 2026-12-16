import { useEffect, useState } from 'react';
import Landing from '@/pages/Landing';
import AuthPage from '@/pages/AuthPage';
import BriefWizard from '@/pages/BriefWizard';
import CampaignLibrary from '@/pages/CampaignLibrary';
import CampaignWorkspace, { type WorkspaceSource } from '@/pages/CampaignWorkspace';
import HowItWorks from '@/pages/HowItWorks';
import SamplePicker from '@/pages/SamplePicker';
import BrandKit from '@/pages/BrandKit';
import AdminUsage from '@/pages/AdminUsage';
import { checkIsAdmin } from '@/lib/adminUsage';
import { clearBrandCache } from '@/lib/brand';
import type { BriefInput } from '@/lib/campaigns';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { ToastProvider, useToast } from '@/components/Toast';
import { useSession } from '@/hooks/useSession';
import type { SampleId } from '@/lib/sample';
import { openedFromPasswordReset, signOut } from '@/lib/supabase';

type Screen = 'landing' | 'auth' | 'brief' | 'library' | 'campaign' | 'how' | 'samples' | 'brand' | 'admin';

// The usage dashboard has its own address so admins can bookmark it: #/admin/usage
const ADMIN_HASH = '#/admin/usage';
const openedAdmin = () => typeof window !== 'undefined' && window.location.hash.startsWith(ADMIN_HASH);
// Sample-data preview of the dashboard, for local development only: #/admin/usage?demo
const openedAdminDemo = () => import.meta.env.DEV && typeof window !== 'undefined' && window.location.hash === `${ADMIN_HASH}?demo`;

function App() {
  const { session, loading, idleSignedOut } = useSession();
  // A reset-password email link lands here signed in, so go straight to choosing a new password.
  const [resettingPassword, setResettingPassword] = useState(openedFromPasswordReset);
  const [screen, setScreen] = useState<Screen>(openedFromPasswordReset ? 'auth' : openedAdmin() ? 'admin' : 'landing');
  const [previous, setPrevious] = useState<Screen>('landing');
  const [afterAuth, setAfterAuth] = useState<Screen>('library');
  const [source, setSource] = useState<WorkspaceSource | null>(null);
  const [justCreated, setJustCreated] = useState(false);
  // A post to open straight on the Post now sheet, when arriving from the library's Due list.
  const [openPostId, setOpenPostId] = useState<string | null>(null);
  // Set when the brief is opened from My brand, so it starts from that brand rather than the "how do you want to start?" choice.
  const [briefBrandId, setBriefBrandId] = useState<string | null>(null);
  // Set when the brief is opened from a brand that hasn't been saved: the answers it already has.
  const [briefSeed, setBriefSeed] = useState<Partial<BriefInput> | null>(null);
  // Which brand My brand opens on (null for the list). `visit` reopens the list when My brand is clicked again.
  const [brandPage, setBrandPage] = useState<{ editId: string | null; visit: number }>({ editId: null, visit: 0 });

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen]);

  // Signed out (idle, or from another tab) while on a screen that needs an account: go back to the main page.
  const needsAccount = screen === 'library' || screen === 'brand' || (screen === 'campaign' && source?.kind === 'remote');
  useEffect(() => {
    if (!loading && !session && needsAccount) setScreen('landing');
  }, [loading, session, needsAccount]);

  // Keep the address in step with the dashboard, and open it when someone pastes the link.
  useEffect(() => {
    if (screen === 'admin' && !openedAdmin()) history.replaceState(null, '', ADMIN_HASH);
    if (screen !== 'admin' && openedAdmin()) history.replaceState(null, '', window.location.pathname + window.location.search);
  }, [screen]);
  useEffect(() => {
    const onHash = () => openedAdmin() && setScreen('admin');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Admins see a Usage link in the header. The data itself is guarded in the database, not here.
  const [isAdmin, setIsAdmin] = useState(false);
  const userId = session?.user.id;
  useEffect(() => {
    let active = true;
    if (userId) checkIsAdmin().then((ok) => active && setIsAdmin(ok));
    else setIsAdmin(false);
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) clearBrandCache();
  }, [userId]);

  function go(next: Screen) {
    if (next === 'brief') {
      setBriefBrandId(null);
      setBriefSeed(null);
    }
    if (next === 'brand') setBrandPage((b) => ({ editId: null, visit: b.visit + 1 }));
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

  function openCampaign(id: string, created = false, postId: string | null = null) {
    setOpenPostId(postId);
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
          onUsage={isAdmin ? () => go('admin') : undefined}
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
              key={briefBrandId ?? (briefSeed ? 'seeded' : 'brief')}
              startBrandId={briefBrandId}
              startValues={briefSeed}
              signedIn={!!session}
              onNeedAuth={() => {
                setAfterAuth('brief');
                go('auth');
              }}
              onCreated={(id) => openCampaign(id, true)}
              // Cancel goes back to where the brief was opened: My brand when it came from a brand's Start button.
              onExit={() => go(briefBrandId || briefSeed ? 'brand' : session ? 'library' : 'landing')}
              onEditBrand={(id) => {
                go('brand');
                setBrandPage((b) => ({ ...b, editId: id }));
              }}
            />
          )}
          {screen === 'library' && <CampaignLibrary onStart={() => go('brief')} onSample={() => go('samples')} onOpen={(id, postId) => openCampaign(id, false, postId ?? null)} />}
          {screen === 'campaign' && source && (
            <CampaignWorkspace
              key={source.kind === 'remote' ? source.id : `sample-${source.id}`}
              source={source}
              celebrateOnOpen={justCreated}
              openPostId={openPostId}
              onBack={() => go(source.kind === 'sample' ? 'landing' : 'library')}
              onHowItWorks={() => go('how')}
              onStartOwn={() => go('brief')}
              onMoreSamples={() => go('samples')}
            />
          )}
          {screen === 'brand' && session && (
            <BrandKit
              key={`${brandPage.visit}-${brandPage.editId ?? ''}`}
              editId={brandPage.editId}
              onBack={() => go(previous === 'brand' ? 'library' : previous)}
              onStart={(id) => {
                go('brief');
                setBriefBrandId(id);
              }}
              onStartUnsaved={(values) => {
                go('brief');
                setBriefSeed(values);
              }}
            />
          )}
          {screen === 'admin' && (
            <AdminUsage
              signedIn={!!session}
              demo={openedAdminDemo()}
              onBack={() => go(session ? 'library' : 'landing')}
              onSignIn={() => {
                setAfterAuth('admin');
                go('auth');
              }}
            />
          )}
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

import { useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { openedFromPasswordReset, signOut, supabase } from '@/lib/supabase';

/** Signed-in people are signed out after this long without touching the app, in any tab. */
export const IDLE_LIMIT_MS = 30 * 60 * 1000;
const ACTIVE_KEY = 'flaunt.lastActive';
// Writing on every scroll or keypress is wasteful; once every 15 seconds is plenty.
const WRITE_EVERY_MS = 15 * 1000;
const CHECK_EVERY_MS = 60 * 1000;

function readLastActive(): number | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    const at = raw ? Number(raw) : NaN;
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

function writeLastActive(at = Date.now()) {
  try {
    localStorage.setItem(ACTIVE_KEY, String(at));
  } catch {
    // Without storage the idle check falls back to this tab's own memory.
  }
}

function clearLastActive() {
  try {
    localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // Nothing to clear.
  }
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  /** True once this tab has signed someone out for being idle, so the app can say why. */
  const [idleSignedOut, setIdleSignedOut] = useState(false);
  const lastActive = useRef(Date.now());

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      let current = data.session;
      // A session saved long ago is not trusted just because the browser kept it.
      // (The reset-password link signs people in fresh, so it is exempt.)
      const stored = readLastActive();
      if (current && !openedFromPasswordReset && (stored === null || Date.now() - stored > IDLE_LIMIT_MS)) {
        await signOut();
        clearLastActive();
        current = null;
        if (stored !== null) setIdleSignedOut(true);
      } else if (current) {
        writeLastActive();
      }
      if (!active) return;
      setSession(current);
      setLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') {
        lastActive.current = Date.now();
        writeLastActive();
        setIdleSignedOut(false);
      }
      if (event === 'SIGNED_OUT') clearLastActive();
      setSession(next);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const signedIn = !!session;

  useEffect(() => {
    if (!signedIn) return;
    let lastWrite = 0;

    function markActive() {
      const now = Date.now();
      lastActive.current = now;
      if (now - lastWrite > WRITE_EVERY_MS) {
        lastWrite = now;
        writeLastActive(now);
      }
    }

    async function checkIdle() {
      // Another tab may have been in use, so take the most recent activity from either place.
      const latest = Math.max(lastActive.current, readLastActive() ?? 0);
      if (Date.now() - latest <= IDLE_LIMIT_MS) return;
      await signOut();
      clearLastActive();
      setIdleSignedOut(true);
    }

    function onVisible() {
      // Coming back to a tab that sat in the background: check before counting this as activity.
      if (document.visibilityState === 'visible') checkIdle();
    }

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, markActive, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(checkIdle, CHECK_EVERY_MS);
    return () => {
      events.forEach((e) => window.removeEventListener(e, markActive));
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [signedIn]);

  return { session, loading, idleSignedOut };
}

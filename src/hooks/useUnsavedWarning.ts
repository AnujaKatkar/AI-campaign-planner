import { useEffect } from 'react';

/**
 * While `active`, closing the tab, reloading or leaving the site asks the person to confirm first.
 * (Browsers show their own wording; a page can't change it.)
 */
export function useUnsavedWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      // Some browsers still need a return value to show the prompt.
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active]);
}

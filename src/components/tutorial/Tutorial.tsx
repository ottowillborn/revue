import { useAccount } from '../../store/account';
import { useGame } from '../../store/game';
import { useTutorial } from '../../store/tutorial';
import { ErrorBoundary } from '../ErrorBoundary';
import { lazyPage } from '../lazyPage';

export const TutorialDialog = lazyPage(() => import('./TutorialDialog').then((m) => m.TutorialDialog), { quiet: true });

/** Shown once to a new account on its home page, or from Settings. Mounted only while open, so it always starts at step 1. */
export function Tutorial() {
  const user = useAccount((s) => (s.status === 'signedIn' ? s.user?.id : undefined));
  const atHome = useAccount((s) => s.view === 'home');
  const inGame = useGame((s) => s.game !== null);
  const open = useTutorial((s) => s.open);
  const welcome = useTutorial((s) => s.welcome);
  if (!user || !(open || (welcome === user && atHome && !inGame))) return null;
  return (
    <ErrorBoundary quiet>
      <TutorialDialog user={user} />
    </ErrorBoundary>
  );
}

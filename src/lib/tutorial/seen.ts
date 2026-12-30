/** Which accounts have closed the tutorial, remembered per user in localStorage. */
const key = (user: string) => `revue:tutorial:seen:${user}`;

export function tutorialSeen(user: string): boolean {
  try {
    return localStorage.getItem(key(user)) !== null;
  } catch {
    return false;
  }
}

export function markTutorialSeen(user: string) {
  try {
    localStorage.setItem(key(user), '1');
  } catch {
    // Storage blocked: it may show again next visit.
  }
}

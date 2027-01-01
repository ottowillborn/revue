const BY_CODE: Record<string, string> = {
  invalid_credentials: 'Wrong email or password.',
  user_already_exists: 'There is already an account with this email. Sign in instead.',
  email_exists: 'There is already an account with this email. Sign in instead.',
  email_not_confirmed: 'Confirm your email first: open the link in the message you got when you signed up.',
  email_address_invalid: 'That email address can’t be used.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes and try again.',
  over_email_send_rate_limit: 'Too many tries. Wait a few minutes and try again.',
  signup_disabled: 'New accounts are closed for now.',
};
const BY_MESSAGE: Record<string, string> = {
  'Invalid login credentials': BY_CODE.invalid_credentials!,
  'User already registered': BY_CODE.user_already_exists!,
};

/** What went wrong with a Supabase call, in plain words. */
export function accountError(e: unknown): string {
  const { message, code, status, name } = (typeof e === 'object' && e ? e : { message: String(e) }) as {
    message?: string;
    code?: string;
    status?: number;
    name?: string;
  };
  const text = message ?? '';
  const known = (code && BY_CODE[code]) || BY_MESSAGE[text];
  if (known) return known;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'You’re offline.';
  if (/Failed to fetch|Load failed|NetworkError|timed out|aborted/i.test(text) || name === 'AuthRetryableFetchError' || (status ?? 0) >= 500)
    return 'The account server can’t be reached. Check your connection and try again.';
  return text || 'Something went wrong. Try again.';
}

import { expect, it } from 'vitest';
import { accountError } from './accountError';
import { pageTitle } from './pageTitle';

it('puts account errors in plain words', () => {
  expect(accountError({ message: 'x', code: 'invalid_credentials' })).toBe('Wrong email or password.');
  expect(accountError({ message: 'User already registered' })).toMatch(/already an account/);
  expect(accountError(new TypeError('Failed to fetch'))).toMatch(/can’t be reached/);
  expect(accountError({ message: '{}', name: 'AuthRetryableFetchError', status: 503 })).toMatch(/can’t be reached/);
  expect(accountError(new Error('Something specific'))).toBe('Something specific');
  expect(accountError({})).toMatch(/Try again/);
});

it('names the page in the title', () => {
  const at = { view: 'home', game: null, opening: null };
  expect(pageTitle(at)).toBe('ReVue');
  expect(pageTitle({ ...at, view: 'train' })).toBe('Train · ReVue');
  expect(pageTitle({ ...at, view: 'train', opening: 'Italian Game' })).toBe('Italian Game · ReVue');
  expect(pageTitle({ ...at, game: { headers: { White: 'a', Black: 'b' } } })).toBe('a vs b · ReVue');
});

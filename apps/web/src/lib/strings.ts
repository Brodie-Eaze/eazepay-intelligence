/**
 * Shared UI copy.
 *
 * Centralise strings that show up in 2+ places so the voice stays
 * consistent and changes happen once. See `voice.md` for the principles
 * these strings live by.
 *
 * Keep this small. Page-specific copy stays in its page.
 */

export const ACTIONS = {
  cancel: 'Cancel',
  save: 'Save',
  saving: 'Saving…',
  saveChanges: 'Save changes',
  tryAgain: 'Try again',
  retry: 'Retry',
  confirm: 'Confirm',
  delete: 'Delete',
  remove: 'Remove',
  revoke: 'Revoke',
  copy: 'Copy',
  dismiss: 'Dismiss',
  close: 'Close',
  back: 'Back',
  continue: 'Continue',
  signIn: 'Sign in',
  signOut: 'Sign out',
  signingIn: 'Signing in…',
} as const;

export const STATES = {
  loading: 'Loading…',
  saving: 'Saving…',
  submitting: 'Submitting…',
  verifying: 'Verifying…',
  noData: 'No data.',
} as const;

export const ERRORS = {
  generic: 'Something went wrong. Try again.',
  loadFailed: "Couldn't load this. Try again.",
  saveFailed: "Couldn't save. Try again.",
  submitFailed: "Couldn't submit. Try again.",
  network: "We couldn't reach the API. Check your connection and retry.",
} as const;

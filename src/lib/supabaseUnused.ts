/**
 * Stands in for the parts of supabase-js ReVue doesn't use (realtime, storage
 * and edge functions; see vite.config.ts), which are half of its size. The
 * client still creates them and tells realtime about each new token. Anything
 * missing here after an update fails the build or supabaseUnused.test.ts.
 */
export class RealtimeClient {
  setAuth() {
    return Promise.resolve();
  }
}
export class StorageClient {}
export class StorageApiError extends Error {}
export class FunctionsClient {}
export class FunctionsError extends Error {}
export class FunctionsFetchError extends FunctionsError {}
export class FunctionsHttpError extends FunctionsError {}
export class FunctionsRelayError extends FunctionsError {}
export const FunctionRegion = {};

/**
 * useStore.ts — No module-level side effects.
 * Previous version called store.subscribe() at module level which
 * triggered the circular init chain → "Cannot access 'T' before initialization"
 */
import { useSyncExternalStore } from "react";
import { store } from "@/lib/store";

// getSnapshot builds a new object only when called;
// useSyncExternalStore compares by reference so we cache it.
let _cache: ReturnType<typeof buildSnapshot> | null = null;

function buildSnapshot() {
  return {
    chats:         store.chats,
    profile:       store.profile,
    chatCount:     store.chatCount,
    chatsLoaded:   store.chatsLoaded,
    profileLoaded: store.profileLoaded,
  };
}

// Lazily create the snapshot on first call
function getSnapshot() {
  if (!_cache) _cache = buildSnapshot();
  return _cache;
}

// subscribe wires the store listener and invalidates the cache on change
function subscribe(cb: () => void) {
  return store.subscribe(() => {
    _cache = buildSnapshot(); // rebuild stable ref
    cb();
  });
}

export function useStore() {
  return useSyncExternalStore(subscribe, getSnapshot);
}

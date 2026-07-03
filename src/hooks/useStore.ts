/**
 * useStore.ts
 * React hook for the global store.
 * CRITICAL: getSnapshot must return the SAME reference when nothing changed.
 * Returning a new object literal every call causes React error #185
 * (Maximum update depth exceeded).
 */
import { useSyncExternalStore } from "react";
import { store } from "@/lib/store";

// Stable snapshot — same object reference until store._notify() is called
let _snapshot = {
  chats:         store.chats,
  profile:       store.profile,
  chatCount:     store.chatCount,
  chatsLoaded:   store.chatsLoaded,
  profileLoaded: store.profileLoaded,
};

// Rebuild snapshot only when store notifies (i.e. data actually changed)
store.subscribe(() => {
  _snapshot = {
    chats:         store.chats,
    profile:       store.profile,
    chatCount:     store.chatCount,
    chatsLoaded:   store.chatsLoaded,
    profileLoaded: store.profileLoaded,
  };
});

function getSnapshot() { return _snapshot; }
function subscribe(cb: () => void) { return store.subscribe(cb); }

export function useStore() {
  return useSyncExternalStore(subscribe, getSnapshot);
}

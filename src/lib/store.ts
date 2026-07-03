/**
 * store.ts — Pure in-memory global store. ZERO imports.
 * No firebase, no react, no config. Nothing that can cause circular TDZ.
 * Firebase subscription is wired externally by AppShell after everything inits.
 */

export interface Conv {
  id: string; title: string; updatedAt: any;
  starred?: boolean; pinned?: boolean; model?: string;
}
export interface ProfileData {
  displayName: string | null; avatarUrl: string | null;
  bio: string | null; email: string | null;
}

type Listener = () => void;
type Unsub = () => void;

class GlobalStore {
  chats:         Conv[]           = [];
  profile:       ProfileData | null = null;
  chatCount      = 0;
  chatsLoaded    = false;
  profileLoaded  = false;
  private _listeners = new Set<Listener>();
  private _unsub:    Unsub | null = null;

  subscribe(fn: Listener): Unsub {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  notify() { this._listeners.forEach(fn => fn()); }

  setUnsub(fn: Unsub | null) {
    this._unsub?.();
    this._unsub = fn;
  }

  setChats(chats: Conv[]) {
    this.chats = chats;
    this.chatCount = chats.length;
    this.chatsLoaded = true;
    this.notify();
  }

  setProfile(p: ProfileData) {
    this.profile = p;
    this.profileLoaded = true;
    this.notify();
  }

  upsertChat(conv: Conv) {
    const idx = this.chats.findIndex(c => c.id === conv.id);
    this.chats = idx >= 0
      ? this.chats.map((c, i) => i === idx ? { ...c, ...conv } : c)
      : [conv, ...this.chats];
    this.chatCount = this.chats.length;
    this.notify();
  }

  removeChat(id: string) {
    this.chats = this.chats.filter(c => c.id !== id);
    this.chatCount = this.chats.length;
    this.notify();
  }

  reset() {
    this._unsub?.();
    this._unsub = null;
    this.chats = []; this.profile = null;
    this.chatCount = 0; this.chatsLoaded = false; this.profileLoaded = false;
    this.notify();
  }
}

export const store = new GlobalStore();

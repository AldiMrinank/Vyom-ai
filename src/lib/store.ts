/**
 * store.ts — Global reactive store (pure TypeScript, no React imports)
 * Fixes circular import / TDZ crash by keeping this module React-free.
 */

import { collection, query, where, orderBy, limit, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { db } from "@/integrations/firebase/config";

export interface Conv {
  id: string;
  title: string;
  updatedAt: any;
  starred?: boolean;
  pinned?: boolean;
  model?: string;
}

export interface ProfileData {
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  email: string | null;
}

type Listener = () => void;

class GlobalStore {
  chats:          Conv[]          = [];
  profile:        ProfileData | null = null;
  chatCount       = 0;
  chatsLoaded     = false;
  profileLoaded   = false;

  private _userId:    string | null  = null;
  private _unsub:     Unsubscribe | null = null;
  private _listeners: Set<Listener>  = new Set();

  subscribe(fn: Listener): () => void {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  getSnapshot() { return this; }

  private _notify() {
    this._listeners.forEach(fn => fn());
  }

  init(userId: string) {
    if (this._userId === userId && this.chatsLoaded) return;
    this._userId = userId;
    this.chatsLoaded = false;
    this._unsub?.();
    this._subscribeChats(userId);
  }

  private _subscribeChats(userId: string) {
    if (!db) { this.chatsLoaded = true; this._notify(); return; }
    try {
      const q = query(
        collection(db, "conversations"),
        where("userId", "==", userId),
        orderBy("updatedAt", "desc"),
        limit(100)
      );
      this._unsub = onSnapshot(
        q,
        snap => {
          this.chats      = snap.docs.map(d => ({ id: d.id, ...d.data() } as Conv));
          this.chatCount  = this.chats.length;
          this.chatsLoaded = true;
          this._notify();
        },
        () => { this.chatsLoaded = true; this._notify(); }
      );
    } catch {
      this.chatsLoaded = true;
      this._notify();
    }
  }

  setProfile(p: ProfileData) {
    this.profile       = p;
    this.profileLoaded = true;
    this._notify();
  }

  upsertChat(conv: Conv) {
    const idx = this.chats.findIndex(c => c.id === conv.id);
    if (idx >= 0) {
      this.chats = this.chats.map((c, i) => i === idx ? { ...c, ...conv } : c);
    } else {
      this.chats = [conv, ...this.chats];
    }
    this.chatCount = this.chats.length;
    this._notify();
  }

  removeChat(id: string) {
    this.chats     = this.chats.filter(c => c.id !== id);
    this.chatCount = this.chats.length;
    this._notify();
  }

  reset() {
    this._unsub?.();
    this._unsub        = null;
    this._userId       = null;
    this.chats         = [];
    this.profile       = null;
    this.chatCount     = 0;
    this.chatsLoaded   = false;
    this.profileLoaded = false;
    this._notify();
  }
}

export const store = new GlobalStore();

import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Home, Clock, User, BookMarked, Compass } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState, Suspense, lazy } from "react";
import { useAuth } from "@/hooks/useAuth";
import { store } from "@/lib/store";
import { useStore } from "@/hooks/useStore";
import Skeleton from "./Skeleton";

const VyomLogo = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
    <defs>
      <linearGradient id="vaG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%"   stopColor="#22D3EE"/>
        <stop offset="50%"  stopColor="#8B5CF6"/>
        <stop offset="100%" stopColor="#EC4899"/>
      </linearGradient>
    </defs>
    <path d="M4 8L14 30L20 16L26 30L36 8" stroke="url(#vaG)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

// Lazy-load heavy pages
const Home_     = lazy(() => import("@/pages/Home"));
const Explore_  = lazy(() => import("@/pages/Explore"));
const History_  = lazy(() => import("@/pages/History"));
const Library_  = lazy(() => import("@/pages/Library"));
const Profile_  = lazy(() => import("@/pages/Profile"));

const PageFallback = () => (
  <div className="px-5 pt-5 space-y-4">
    <Skeleton className="h-10 w-2/3 rounded-2xl"/>
    <Skeleton className="h-40 rounded-3xl"/>
    <Skeleton className="h-16 rounded-2xl"/>
    <Skeleton className="h-16 rounded-2xl"/>
  </div>
);

// Keep-alive wrapper: renders the child once and hides/shows with CSS
// This prevents remounting on tab switch (fixes issues 77, 79, 93, 94)
function KeepAlive({ active, children }: { active: boolean; children: React.ReactNode }) {
  const mountedRef = useRef(false);
  if (active) mountedRef.current = true;
  if (!mountedRef.current) return null;
  return (
    <div style={{ display: active ? "block" : "none", height: "100%" }}>
      {children}
    </div>
  );
}

const TAB_ROUTES = ["/", "/explore", "/history", "/library", "/profile"];

const AppShell = () => {
  const location = useLocation();
  const { user } = useAuth();
  const storeSnap = useStore();

  // Wire Firestore real-time subscription when user logs in
  useEffect(() => {
    if (!user) { store.reset(); return; }
    const uid = user.uid;
    store.chatsLoaded = false;
    store.notify();

    // Import both firebase modules dynamically — db is resolved inside the callback
    Promise.all([
      import("@/integrations/firebase/config"),
      import("firebase/firestore"),
    ]).then(([{ db }, { collection, query, where, orderBy, limit, onSnapshot }]) => {
      if (!db) { store.chatsLoaded = true; store.notify(); return; }
      const q = query(
        collection(db, "conversations"),
        where("userId", "==", uid),
        orderBy("updatedAt", "desc"),
        limit(100)
      );
      const unsub = onSnapshot(
        q,
        snap => { store.setChats(snap.docs.map(d => ({ id: d.id, ...d.data() } as any))); },
        ()   => { store.chatsLoaded = true; store.notify(); }
      );
      store.setUnsub(unsub);
    }).catch(() => { store.chatsLoaded = true; store.notify(); });

    return () => store.setUnsub(null);
  }, [user?.uid]);

  const isTab = TAB_ROUTES.includes(location.pathname);

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col bg-[#080810]">
      {/* Tab pages — always mounted, hidden when not active (keep-alive) */}
      {isTab ? (
        <main className="flex-1 pb-28">
          <KeepAlive active={location.pathname === "/"}>
            <Suspense fallback={<PageFallback/>}><Home_/></Suspense>
          </KeepAlive>
          <KeepAlive active={location.pathname === "/explore"}>
            <Suspense fallback={<PageFallback/>}><Explore_/></Suspense>
          </KeepAlive>
          <KeepAlive active={location.pathname === "/history"}>
            <Suspense fallback={<PageFallback/>}><History_/></Suspense>
          </KeepAlive>
          <KeepAlive active={location.pathname === "/library"}>
            <Suspense fallback={<PageFallback/>}><Library_/></Suspense>
          </KeepAlive>
          <KeepAlive active={location.pathname === "/profile"}>
            <Suspense fallback={<PageFallback/>}><Profile_/></Suspense>
          </KeepAlive>
        </main>
      ) : (
        /* Non-tab routes (Chat, Voice, etc.) render normally */
        <main className="flex-1 animate-fade-in">
          <Outlet/>
        </main>
      )}
      {isTab && <BottomNav unread={storeSnap.chatCount} />}
    </div>
  );
};

function BottomNav({ unread }: { unread: number }) {
  const navItems = [
    { to: "/",        icon: Home,       label: "Home"    },
    { to: "/explore", icon: Compass,    label: "Explore" },
    { to: "/history", icon: Clock,      label: "History", badge: unread > 0 ? Math.min(unread, 99) : 0 },
    { to: "/library", icon: BookMarked, label: "Library" },
    { to: "/profile", icon: User,       label: "Profile" },
  ];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-md px-3"
      style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom,0px))" }}>
      <div className="h-px w-full"
        style={{ background: "linear-gradient(90deg,transparent,rgba(139,92,246,0.6) 30%,rgba(34,211,238,0.5) 70%,transparent)" }}/>
      <div className="flex items-center justify-around rounded-[28px] px-1 py-2 border border-white/[0.06]"
        style={{ backdropFilter:"blur(40px) saturate(180%)", background:"rgba(8,8,20,0.88)", boxShadow:"0 -4px 32px rgba(139,92,246,0.12),0 8px 32px rgba(0,0,0,0.4)" }}>
        {navItems.map((item, idx) => {
          if (idx === 2) {
            return (
              <NavLink key={item.to} to={item.to} end className="group relative -mt-8 flex flex-col items-center">
                {({ isActive }) => (<>
                  <span className={cn("absolute -inset-1 rounded-full opacity-0 transition-opacity duration-300 pointer-events-none", isActive ? "opacity-60" : "group-hover:opacity-40")}
                    style={{ background:"radial-gradient(circle,rgba(139,92,246,0.6),transparent 70%)", filter:"blur(8px)" }}/>
                  <span className={cn("relative flex h-[58px] w-[58px] items-center justify-center rounded-full border-2 transition-all duration-300", isActive ? "border-purple-400/60 scale-105" : "border-purple-500/30")}
                    style={{ background:"linear-gradient(135deg,#8B5CF6 0%,#6D28D9 50%,#3B82F6 100%)", boxShadow:"0 0 24px rgba(139,92,246,0.6),0 0 48px rgba(139,92,246,0.3),inset 0 1px 0 rgba(255,255,255,0.2)" }}>
                    <VyomLogo size={24}/>
                  </span>
                  {item.badge! > 0 && (
                    <span className="absolute -top-1 right-2 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white shadow-[0_0_8px_rgba(239,68,68,0.7)]">
                      {item.badge! > 9 ? "9+" : item.badge}
                    </span>
                  )}
                  <span className="mt-1.5 text-[9px] text-white/30 font-medium">{item.label}</span>
                </>)}
              </NavLink>
            );
          }
          return (
            <NavLink key={item.to} to={item.to} end={item.to === "/"}
              className={({ isActive }) => cn(
                "group relative flex flex-col items-center gap-0.5 rounded-2xl px-3 py-1.5 transition-all duration-200 min-w-[52px]",
                isActive && "text-primary-glow"
              )}>
              {({ isActive }) => (<>
                <div className="relative">
                  <item.icon className={cn("h-5 w-5 transition-all duration-200", isActive ? "text-purple-400" : "text-white/30 group-hover:text-white/60")} strokeWidth={isActive ? 2.5 : 2}/>
                  {(item as any).badge > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
                      {(item as any).badge > 9 ? "9+" : (item as any).badge}
                    </span>
                  )}
                </div>
                <span className={cn("text-[9px] font-medium transition-all", isActive ? "text-purple-400" : "text-white/25")}>
                  {item.label}
                </span>
                {isActive && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 h-0.5 w-4 rounded-full bg-purple-400 shadow-[0_0_8px_rgba(167,139,250,0.9)]"/>}
              </>)}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

export default AppShell;

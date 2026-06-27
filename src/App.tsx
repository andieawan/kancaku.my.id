import React, { useState, useEffect } from "react";
import { supabase, isSupabaseConfigured } from "./supabase";
import { UserProfile } from "./types";
import Login from "./components/Login";
import Sidebar from "./components/Sidebar";
import ChatArea from "./components/ChatArea";
import AdminDashboard from "./components/AdminDashboard";
import SupabaseSetupBanner from "./components/SupabaseSetupBanner";
import { MessageSquare, Loader2, Database, Copy, Check, RefreshCw, LogOut } from "lucide-react";

export default function App() {
  const [loading, setLoading] = useState<boolean>(true);
  const [currentProfile, setCurrentProfile] = useState<UserProfile | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState<boolean>(false);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [isAdminDashboardOpen, setIsAdminDashboardOpen] = useState<boolean>(false);
  
  // Theme state: dark mode stored in localstorage, defaults to true for classic dark theme
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("kc-theme");
    return saved !== null ? saved === "dark" : true;
  });

  // SQL Schema snippet for self-healing instructions inside the application
  const sqlSchemaSnippet = `-- SQL SCHEMA SETUP FOR KONCOKU PWA WITH SUPABASE
-- 1. Create the Users Profile table (linked to Supabase auth.users)
create table if not exists public.users (
  id uuid references auth.users on delete cascade primary key,
  username text unique not null,
  role text default 'user' not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Create the Chats table
create table if not exists public.chats (
  chat_id text primary key,
  type text not null check (type in ('global', 'private')),
  participants text[] not null, -- Array of user UUIDs
  last_message_text text,
  last_message_time timestamp with time zone default timezone('utc'::text, now())
);

-- 3. Create the Messages table
create table if not exists public.messages (
  id uuid default gen_random_uuid() primary key,
  chat_id text references public.chats(chat_id) on delete cascade not null,
  sender_id text not null,
  sender_name text not null,
  text text not null,
  timestamp timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 4. Disable Row Level Security (RLS) for easy development
alter table public.users disable row level security;
alter table public.chats disable row level security;
alter table public.messages disable row level security;

-- 5. Enable Supabase Realtime for instant messaging updates
begin;
  alter publication supabase_realtime add table public.chats;
  alter publication supabase_realtime add table public.messages;
commit;`;

  // Track auth state changes
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        try {
          const { data: profile, error } = await supabase
            .from("users")
            .select("*")
            .eq("id", session.user.id)
            .maybeSingle();

          if (error) {
            console.warn("Error fetching user profile:", error);
            const errMsg = error.message || "";
            if (errMsg.includes("relation") && errMsg.includes("does not exist")) {
              setDbError("TableMissing");
            } else if (errMsg.includes("row-level security") || error.code === "42501") {
              setDbError("RLSBlocked");
            }
          }

          if (profile) {
            setDbError(null);
            const userRole = profile.username === "cs_0" ? "admin" : (profile.role || (localStorage.getItem(`admin_override_${session.user.id}`) === "true" || profile.username === "admin" ? "admin" : "user"));
            setCurrentProfile({
              uid: session.user.id,
              username: profile.username,
              createdAt: profile.created_at,
              role: userRole
            });
          } else {
            // Check if this is a newly created user (within last 2 minutes)
            const isNewUser = session.user.created_at ? (new Date().getTime() - new Date(session.user.created_at).getTime()) < 120000 : false;
            
            if (!isNewUser) {
              console.warn("Profile not found in database. The database may have been reset. Signing out.");
              await supabase.auth.signOut();
              setCurrentProfile(null);
              setDbError(null); // Or show a specific error
            } else {
              // Wait for Login.tsx to complete the insertion
              console.log("New user detected, waiting for profile creation...");
              // We'll just leave currentProfile as null for a moment.
              // Login.tsx will trigger handleAuthSuccess again or we can let it be.
            }
          }
        } catch (error) {
          console.warn("Warning retrieving user profile:", error);
        }
      } else {
        setCurrentProfile(null);
        setActiveChatId(null);
        setDbError(null);
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Handle PWA Icon updates
  useEffect(() => {
    const updateIcon = (base64Data: string) => {
      if (!base64Data) return;
      let link: HTMLLinkElement | null = document.querySelector("link[rel~='icon']");
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.href = base64Data;
      
      let appleLink: HTMLLinkElement | null = document.querySelector("link[rel~='apple-touch-icon']");
      if (!appleLink) {
        appleLink = document.createElement("link");
        appleLink.rel = "apple-touch-icon";
        document.head.appendChild(appleLink);
      }
      appleLink.href = base64Data;
      
      // Update PWA Manifest dynamically
      const manifest = {
        short_name: "Koncoku",
        name: "Koncoku PWA",
        description: "A lightweight, real-time messaging Progressive Web App called Koncoku.",
        icons: [
          { src: base64Data, sizes: "192x192", type: "image/png", purpose: "any maskable" },
          { src: base64Data, sizes: "512x512", type: "image/png", purpose: "any maskable" }
        ],
        start_url: "/",
        background_color: "#0e1621",
        theme_color: "#17212b",
        display: "standalone",
        orientation: "portrait"
      };
      const manifestString = JSON.stringify(manifest);
      const manifestUrl = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(manifestString)}`;
      let manifestLink: HTMLLinkElement | null = document.querySelector("link[rel='manifest']");
      if (!manifestLink) {
        manifestLink = document.createElement("link");
        manifestLink.rel = "manifest";
        document.head.appendChild(manifestLink);
      }
      manifestLink.href = manifestUrl;
    };

    // Fetch initial icon
    const fetchPwaIcon = async () => {
      try {
        const { data } = await supabase.from("settings").select("value").eq("key", "pwa_icon").maybeSingle();
        if (data?.value) updateIcon(data.value);
      } catch (err) {
        console.warn("Could not load PWA icon", err);
      }
    };
    fetchPwaIcon();

    // Listen to updates from AdminDashboard
    const handleIconEvent = (e: Event) => {
      const customEvent = e as CustomEvent;
      updateIcon(customEvent.detail);
    };
    window.addEventListener("pwaIconUpdated", handleIconEvent);
    
    return () => window.removeEventListener("pwaIconUpdated", handleIconEvent);
  }, []);

  // Sync Dark Mode classes with DOM and LocalStorage
  useEffect(() => {
    const root = window.document.documentElement;
    if (isDarkMode) {
      root.classList.add("dark");
      localStorage.setItem("kc-theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("kc-theme", "light");
    }
  }, [isDarkMode]);

  // Handle Auth success trigger
  const handleAuthSuccess = async () => {
    setLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
    if (user) {
      const { data: profile, error: selectError } = await supabase
        .from("users")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (selectError) {
        console.warn("Error on auth success profile fetch:", selectError);
        const errMsg = selectError.message || "";
        if (errMsg.includes("relation") && errMsg.includes("does not exist")) {
          setDbError("TableMissing");
        } else if (errMsg.includes("row-level security") || selectError.code === "42501") {
          setDbError("RLSBlocked");
        }
      }

      if (profile) {
        setDbError(null);
        const userRole = profile.username === "cs_0" ? "admin" : (profile.role || (localStorage.getItem(`admin_override_${user.id}`) === "true" || profile.username === "admin" ? "admin" : "user"));
        setCurrentProfile({
          uid: user.id,
          username: profile.username,
          createdAt: profile.created_at,
          role: userRole
        });
      } else {
        const isNewUser = session.user.created_at ? (new Date().getTime() - new Date(session.user.created_at).getTime()) < 120000 : false;
        
        if (!isNewUser) {
          console.warn("Profile not found in database on manual login. The database may have been reset. Signing out.");
          await supabase.auth.signOut();
          setCurrentProfile(null);
          setDbError(null);
        } else {
          console.log("New user detected, waiting for profile creation in manual login...");
          // We can fetch it after a small delay in case Login.tsx just created it
          setTimeout(async () => {
             const { data: delayedProfile } = await supabase.from("users").select("*").eq("id", user.id).maybeSingle();
             if (delayedProfile) {
                const delayedRole = delayedProfile.username === "cs_0" ? "admin" : (delayedProfile.role || (localStorage.getItem(`admin_override_${user.id}`) === "true" || delayedProfile.username === "admin" ? "admin" : "user"));
                setCurrentProfile({
                  uid: user.id,
                  username: delayedProfile.username,
                  createdAt: delayedProfile.created_at,
                  role: delayedRole
                });
             }
          }, 1000);
        }
      }
    }
    setLoading(false);
  };

  const handleConfirmLogout = async () => {
    try {
      await supabase.auth.signOut();
      setCurrentProfile(null);
      setActiveChatId(null);
    } catch (err) {
      console.error("Error signing out:", err);
    } finally {
      setIsLogoutConfirmOpen(false);
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(sqlSchemaSnippet);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  // Show Supabase instructions if credentials are missing
  if (!isSupabaseConfigured) {
    return <SupabaseSetupBanner />;
  }

  // Spinner loader layout
  if (loading) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-kc-bg text-[#f5f5f5]">
        <div className="w-16 h-16 bg-[#5288c1]/10 rounded-2xl flex items-center justify-center mb-4 border border-[#5288c1]/20 text-[#5288c1]">
          <MessageSquare size={32} className="animate-pulse" />
        </div>
        <div className="flex items-center gap-2 text-kc-muted text-sm">
          <Loader2 size={16} className="animate-spin text-[#5288c1]" />
          <span>Menghubungkan ke Koncoku...</span>
        </div>
      </div>
    );
  }


  // Render auth login page if not authenticated
  if (!currentProfile) {
    return <Login onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <div className={`h-screen w-screen flex flex-col md:flex-row overflow-hidden transition-colors duration-300 relative ${
      isDarkMode ? "bg-kc-bg text-[#f5f5f5]" : "bg-slate-50 text-slate-800"
    }`}>
      <div className="h-full w-full flex overflow-hidden">
        {/* Sidebar List (left panel) */}
        <Sidebar
          currentProfile={currentProfile}
          setCurrentProfile={setCurrentProfile}
          activeChatId={activeChatId}
          setActiveChatId={setActiveChatId}
          isDarkMode={isDarkMode}
          setIsDarkMode={setIsDarkMode}
          isMobileChatOpen={activeChatId !== null}
          onLogoutRequest={() => setIsLogoutConfirmOpen(true)}
          setIsAdminDashboardOpen={setIsAdminDashboardOpen}
        />

        {/* Main Chat Area (right panel) */}
        <div className={`flex-1 h-full overflow-hidden transition-all duration-300 ${
          activeChatId === null ? "hidden md:block" : "block"
        }`}>
          <ChatArea
            chatId={activeChatId}
            currentProfile={currentProfile}
            onBack={() => setActiveChatId(null)}
            isDarkMode={isDarkMode}
          />
        </div>
      </div>

      {/* Admin Dashboard Overlay */}
      {isAdminDashboardOpen && (
        <AdminDashboard
          currentProfile={currentProfile}
          onClose={() => setIsAdminDashboardOpen(false)}
          isDarkMode={isDarkMode}
        />
      )}

      {/* Database Error/Troubleshooting Modal */}
      {dbError && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
          <div className={`w-full max-w-lg rounded-2xl p-6 shadow-2xl border transition-all text-left ${
            isDarkMode ? "bg-[#17212b] border-kc-border text-white" : "bg-white border-slate-200 text-slate-800"
          }`}>
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-4 border border-amber-500/20">
              <Database size={24} />
            </div>
            <h3 className="font-bold text-base mb-1.5">
              {dbError === "TableMissing" ? "Tabel Database Belum Dibuat" : "Koneksi Database Terblokir RLS"}
            </h3>
            <p className="text-xs text-kc-muted leading-relaxed mb-4">
              {dbError === "TableMissing" 
                ? "Aplikasi Koncoku mendeteksi bahwa tabel 'users' belum dibuat pada database Supabase Anda. Untuk mengaktifkan obrolan real-time, Anda perlu menyalin schema SQL di bawah ini dan menjalankannya di SQL Editor pada Dashboard Supabase Anda."
                : "Aplikasi Koncoku mendeteksi bahwa akses database terblokir oleh aturan keamanan Row Level Security (RLS). Anda perlu menonaktifkan RLS pada tabel-tabel di Supabase untuk mengizinkan aplikasi melakukan obrolan."}
            </p>

            <div className="mb-4">
              <div className="flex justify-between items-center bg-[#242f3d] px-3 py-2 rounded-t-xl border-b border-kc-border">
                <span className="text-[10px] text-slate-400 font-mono uppercase">supabase_schema.sql</span>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="text-xs text-[#5288c1] hover:text-[#6499d2] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {copiedSql ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  <span>{copiedSql ? "Disalin!" : "Salin SQL"}</span>
                </button>
              </div>
              <pre className="p-3 bg-[#182533] text-emerald-400 font-mono text-[10px] rounded-b-xl overflow-x-auto max-h-48 border-x border-b border-kc-border leading-relaxed">
                {sqlSchemaSnippet}
              </pre>
            </div>

            <div className="text-[11px] text-amber-400 bg-amber-500/5 border border-amber-500/10 p-3 rounded-xl leading-relaxed mb-6">
              💡 <strong>Langkah Penyelesaian:</strong> Buka Dashboard <a href="https://supabase.com" target="_blank" rel="noreferrer" className="text-sky-400 underline">Supabase</a> &rarr; Pilih proyek Anda &rarr; Klik <strong>SQL Editor</strong> &rarr; Klik <strong>New Query</strong> &rarr; Tempel (paste) kode di atas &rarr; Klik tombol <strong>Run</strong>. Setelah itu, segarkan halaman ini.
            </div>

            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={handleConfirmLogout}
                className="py-2 px-4 text-xs font-semibold rounded-xl border border-red-500/20 hover:bg-red-500/10 text-red-400 cursor-pointer transition-all"
              >
                Keluar Sesi
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="py-2 px-5 text-xs font-semibold bg-[#5288c1] hover:bg-[#6499d2] text-white rounded-xl shadow-md cursor-pointer transition-all flex items-center gap-1"
              >
                <RefreshCw size={12} className="animate-spin-slow" />
                <span>Segarkan Halaman</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Logout Confirmation Modal */}
      {isLogoutConfirmOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-xs rounded-2xl p-5 shadow-2xl border text-center transition-all ${
            isDarkMode ? "bg-[#182533] border-kc-border text-white" : "bg-white border-slate-100 text-slate-800"
          }`}>
            <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center mx-auto mb-3 border border-red-500/20">
              <LogOut size={22} className="text-red-500" />
            </div>
            <h3 className="font-bold text-sm mb-1.5">Keluar Akun</h3>
            <p className="text-xs text-kc-muted leading-relaxed mb-5">
              Apakah Anda yakin ingin keluar dari akun Koncoku Anda? Anda harus masuk kembali untuk mengobrol.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setIsLogoutConfirmOpen(false)}
                className={`flex-1 py-2 text-xs font-semibold rounded-xl border cursor-pointer transition-all ${
                  isDarkMode
                    ? "bg-transparent border-kc-border hover:bg-[#202b36] text-slate-300"
                    : "bg-white border-slate-200 hover:bg-slate-100 text-slate-600"
                }`}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmLogout}
                className="flex-1 py-2 text-xs font-semibold bg-red-500 hover:bg-red-600 text-white rounded-xl shadow-md cursor-pointer transition-all"
              >
                Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState, useEffect } from "react";
import { supabase } from "../supabase";
import { LogOut, Search, User, Globe, MessageSquare, Moon, Sun, X, ArrowLeft, RefreshCw, Settings, Copy, Check, ShieldCheck } from "lucide-react";
import { Chat, UserProfile } from "../types";

interface SidebarProps {
  currentProfile: UserProfile;
  setCurrentProfile: (profile: UserProfile | null) => void;
  activeChatId: string | null;
  setActiveChatId: (chatId: string) => void;
  isDarkMode: boolean;
  setIsDarkMode: (dark: boolean) => void;
  isMobileChatOpen: boolean;
  onLogoutRequest: () => void;
  setIsAdminDashboardOpen: (open: boolean) => void;
}

export default function Sidebar({
  currentProfile,
  setCurrentProfile,
  activeChatId,
  setActiveChatId,
  isDarkMode,
  setIsDarkMode,
  isMobileChatOpen,
  onLogoutRequest,
  setIsAdminDashboardOpen
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResult, setSearchResult] = useState<UserProfile | null>(null);
  const [searchError, setSearchError] = useState<string>("");
  const [searching, setSearching] = useState<boolean>(false);

  const [chats, setChats] = useState<Chat[]>([]);
  const [userCache, setUserCache] = useState<Record<string, string>>({}); // uid -> username cache

  // Account Settings States
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [newUsername, setNewUsername] = useState(currentProfile.username);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");
  const [copiedUid, setCopiedUid] = useState(false);

  // Group Chat States
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupSearchQuery, setGroupSearchQuery] = useState("");
  const [groupSearchResults, setGroupSearchResults] = useState<UserProfile[]>([]);
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<UserProfile[]>([]);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [groupCreateError, setGroupCreateError] = useState("");

  // Fetch active chats where the current user is a participant
  useEffect(() => {
    if (!currentProfile.uid) return;

    const fetchChatsAndUsernames = async () => {
      try {
        const { data: fetchedChatsData, error } = await supabase
          .from("chats")
          .select("*")
          .contains("participants", [currentProfile.uid]);

        if (error) {
          console.error("Error fetching chats:", error);
          return;
        }

        const fetchedChats: Chat[] = [];
        const uidsToFetch: string[] = [];

        fetchedChatsData?.forEach((chat) => {
          fetchedChats.push({
            chatId: chat.chat_id,
            type: chat.type,
            participants: chat.participants,
            name: chat.name,
            createdBy: chat.created_by,
            lastMessageText: chat.last_message_text || "",
            lastMessageTime: chat.last_message_time
              ? { seconds: Math.floor(new Date(chat.last_message_time).getTime() / 1000) }
              : null
          });

          if (chat.type === "private") {
            const otherUid = chat.participants.find((p: string) => p !== currentProfile.uid);
            if (otherUid) {
              uidsToFetch.push(otherUid);
            }
          }
        });

        if (uidsToFetch.length > 0) {
          setUserCache((prevCache) => {
            const missingUids = uidsToFetch.filter((uid) => !prevCache[uid]);
            if (missingUids.length > 0) {
              supabase
                .from("users")
                .select("id, username")
                .in("id", missingUids)
                .then(({ data: usersData, error: usersError }) => {
                  if (!usersError && usersData) {
                    setUserCache((current) => {
                      const updated = { ...current };
                      usersData.forEach((u) => {
                        updated[u.id] = u.username;
                      });
                      missingUids.forEach((uid) => {
                        if (!updated[uid]) {
                          updated[uid] = "Pengguna Offline";
                        }
                      });
                      return updated;
                    });
                  }
                })
                .catch((err) => {
                  console.error("Error fetching users for cache:", err);
                });
            }
            return prevCache;
          });
        }

        // Sort chats by lastMessageTime descending
        fetchedChats.sort((a, b) => {
          const timeA = a.lastMessageTime?.seconds || 0;
          const timeB = b.lastMessageTime?.seconds || 0;
          return timeB - timeA;
        });

        setChats(fetchedChats);
      } catch (err) {
        console.error("Error in fetchChatsAndUsernames:", err);
      }
    };

    fetchChatsAndUsernames();

    // Subscribe to chats changes in real-time
    const channel = supabase
      .channel("chats-sidebar-channel")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chats" },
        () => {
          fetchChatsAndUsernames();
        }
      )
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, [currentProfile.uid]);

  // Handle Search for Username
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    const normalizedQuery = searchQuery.trim().toLowerCase();
    
    if (normalizedQuery === currentProfile.username) {
      setSearchError("Anda tidak dapat mengirim pesan pribadi ke diri sendiri");
      setSearchResult(null);
      return;
    }

    setSearching(true);
    setSearchError("");
    setSearchResult(null);

    try {
      const { data: foundUser, error } = await supabase
        .from("users")
        .select("*")
        .eq("username", normalizedQuery)
        .maybeSingle();

      if (error) throw error;

      if (!foundUser) {
        setSearchError("User tidak ditemukan");
        setSearchResult(null);
      } else {
        setSearchResult({
          uid: foundUser.id,
          username: foundUser.username,
          createdAt: foundUser.created_at
        });
      }
    } catch (err: any) {
      console.error("Search error:", err);
      setSearchError("Terjadi kesalahan saat mencari");
    } finally {
      setSearching(false);
    }
  };

  // Open / Create a private chat with searched user
  const handleSelectSearchResult = async (targetUser: UserProfile) => {
    if (!targetUser) return;

    // Generate unique chatId based on sorted UIDs
    const participants = [currentProfile.uid, targetUser.uid].sort();
    const generatedChatId = participants.join("_");

    try {
      const { data: existingChat, error: fetchError } = await supabase
        .from("chats")
        .select("*")
        .eq("chat_id", generatedChatId)
        .maybeSingle();

      if (fetchError) throw fetchError;

      if (!existingChat) {
        const { error: insertError } = await supabase
          .from("chats")
          .insert({
            chat_id: generatedChatId,
            type: "private",
            participants,
            last_message_text: "Memulai percakapan baru...",
            last_message_time: new Date().toISOString()
          });

        if (insertError) throw insertError;
      }

      setUserCache(prev => ({
        ...prev,
        [targetUser.uid]: targetUser.username
      }));

      // Activate chat
      setActiveChatId(generatedChatId);
      
      // Clear search results
      setSearchQuery("");
      setSearchResult(null);
    } catch (err) {
      console.error("Error creating chat:", err);
    }
  };

  // Group Chat Handlers
  const handleGroupSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupSearchQuery.trim()) return;

    const normalizedQuery = groupSearchQuery.trim().toLowerCase();
    if (normalizedQuery === currentProfile.username.toLowerCase()) return; // Don't search self

    try {
      const { data: foundUsers, error } = await supabase
        .from("users")
        .select("*")
        .ilike("username", `%${normalizedQuery}%`)
        .neq("id", currentProfile.uid)
        .limit(10);

      if (error) throw error;
      
      const results = (foundUsers || []).map(u => ({
        uid: u.id,
        username: u.username,
        createdAt: u.created_at
      }));
      setGroupSearchResults(results);
    } catch (err) {
      console.error("Group search error:", err);
    }
  };

  const handleToggleGroupMember = (user: UserProfile) => {
    const isSelected = selectedGroupMembers.some(m => m.uid === user.uid);
    if (isSelected) {
      setSelectedGroupMembers(prev => prev.filter(m => m.uid !== user.uid));
    } else {
      setSelectedGroupMembers(prev => [...prev, user]);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      setGroupCreateError("Nama grup harus diisi");
      return;
    }
    if (selectedGroupMembers.length === 0) {
      setGroupCreateError("Pilih setidaknya 1 anggota");
      return;
    }

    setIsCreatingGroup(true);
    setGroupCreateError("");

    try {
      const generatedChatId = "group_" + Date.now() + "_" + Math.random().toString(36).substr(2, 5);
      const participants = [currentProfile.uid, ...selectedGroupMembers.map(m => m.uid)];

      const { error: insertError } = await supabase
        .from("chats")
        .insert({
          chat_id: generatedChatId,
          type: "group",
          name: groupName.trim(),
          created_by: currentProfile.uid,
          participants,
          last_message_text: `Grup "${groupName.trim()}" dibuat`,
          last_message_time: new Date().toISOString()
        });

      if (insertError) throw insertError;

      // Update cache
      setUserCache(prev => {
        const newCache = { ...prev };
        selectedGroupMembers.forEach(m => {
          newCache[m.uid] = m.username;
        });
        return newCache;
      });

      setIsCreateGroupOpen(false);
      setGroupName("");
      setSelectedGroupMembers([]);
      setGroupSearchResults([]);
      setGroupSearchQuery("");
      setActiveChatId(generatedChatId);
    } catch (err: any) {
      console.error("Error creating group:", err);
      setGroupCreateError(err.message || "Gagal membuat grup");
    } finally {
      setIsCreatingGroup(false);
    }
  };

  // Logout handler
  const handleLogoutClick = () => {
    onLogoutRequest();
  };

  useEffect(() => {
    setNewUsername(currentProfile.username);
  }, [currentProfile.username]);

  const handleCopyUid = () => {
    navigator.clipboard.writeText(currentProfile.uid);
    setCopiedUid(true);
    setTimeout(() => setCopiedUid(false), 2000);
  };

  const getFormattedJoinDate = () => {
    if (!currentProfile.createdAt) return "-";
    try {
      const d = new Date(currentProfile.createdAt);
      return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
    } catch (e) {
      return "-";
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError("");
    setProfileSuccess("");
    
    const trimmed = newUsername.trim().toLowerCase().replace(/[^a-z0-9_.]/g, "");
    if (!trimmed) {
      setProfileError("Username tidak boleh kosong.");
      return;
    }
    if (trimmed.length < 3) {
      setProfileError("Username minimal 3 karakter.");
      return;
    }

    setSavingProfile(true);
    try {
      // Check if username already exists for other users
      const { data: existing, error: checkError } = await supabase
        .from("users")
        .select("id")
        .eq("username", trimmed)
        .neq("id", currentProfile.uid)
        .maybeSingle();

      if (checkError) throw checkError;

      if (existing) {
        setProfileError("Username ini sudah digunakan orang lain.");
        setSavingProfile(false);
        return;
      }

      // Update username in Supabase 'users' table
      const { error: updateError } = await supabase
        .from("users")
        .update({ username: trimmed })
        .eq("id", currentProfile.uid);

      if (updateError) throw updateError;

      // Update parent state
      setCurrentProfile({
        ...currentProfile,
        username: trimmed
      });

      setProfileSuccess("Username berhasil diperbarui!");
    } catch (err: any) {
      console.error("Error updating username:", err);
      setProfileError(err.message || "Gagal memperbarui username");
    } finally {
      setSavingProfile(false);
    }
  };


  return (
    <div
      className={`h-full flex flex-col border-r transition-all duration-300 relative ${
        isDarkMode ? "bg-kc-sidebar border-kc-border text-[#f5f5f5]" : "bg-white border-slate-200 text-slate-800"
      } ${isMobileChatOpen ? "hidden md:flex" : "flex"} w-full md:w-80 shrink-0`}
    >
      {isSettingsOpen && (
        <div className={`absolute inset-0 z-50 flex flex-col h-full overflow-hidden ${
          isDarkMode ? "bg-kc-sidebar text-[#f5f5f5]" : "bg-white text-slate-800"
        }`}>
          {/* Settings Header */}
          <div className={`pt-[calc(1rem+env(safe-area-inset-top))] pb-4 px-4 flex items-center gap-3 border-b shrink-0 ${
            isDarkMode ? "border-kc-border bg-kc-sidebar" : "border-slate-200 bg-slate-50"
          }`}>
            <button
              onClick={() => {
                setIsSettingsOpen(false);
                setProfileError("");
                setProfileSuccess("");
              }}
              className={`p-1.5 rounded-lg transition-colors ${
                isDarkMode ? "hover:bg-[#202b36] text-slate-300" : "hover:bg-slate-200 text-slate-600"
              }`}
              title="Kembali ke Obrolan"
            >
              <ArrowLeft size={18} />
            </button>
            <h2 className="font-bold text-sm">Pengaturan Akun</h2>
          </div>

          {/* Settings Scrollable Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* Avatar & Initial Info */}
            <div className="flex flex-col items-center justify-center py-4 border-b border-dashed border-slate-200 dark:border-kc-border">
              <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-sky-400 to-[#5288c1] flex items-center justify-center font-bold text-white text-xl uppercase shadow-md mb-3">
                {newUsername ? newUsername.substring(0, 2).toUpperCase() : currentProfile.username.substring(0, 2).toUpperCase()}
              </div>
              <span className="font-semibold text-base">@{currentProfile.username}</span>
              <span className="text-xs text-kc-muted mt-1">Koncoku User</span>
            </div>

            {/* Username Update Form */}
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-kc-muted uppercase tracking-wider mb-1.5">
                  Ubah Username
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-kc-muted pointer-events-none text-sm font-medium">
                    @
                  </span>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => {
                      setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""));
                      setProfileError("");
                      setProfileSuccess("");
                    }}
                    placeholder="username_baru"
                    className={`w-full pl-7 pr-3 py-2.5 text-xs rounded-xl focus:outline-none transition-all ${
                      isDarkMode
                        ? "bg-[#242f3d] text-white placeholder-kc-muted border border-transparent focus:border-[#5288c1]/40"
                        : "bg-slate-100 border border-slate-200 text-slate-800 placeholder-slate-400 focus:bg-white focus:border-[#5288c1]/40"
                    }`}
                  />
                </div>
                <p className="text-[10px] text-kc-muted mt-1 leading-relaxed">
                  Gunakan karakter a-z, 0-9, titik, atau garis bawah. Minimal 3 karakter.
                </p>
              </div>

              {profileError && (
                <div className="text-xs text-red-400 bg-red-400/5 border border-red-400/10 p-2.5 rounded-lg">
                  {profileError}
                </div>
              )}

              {profileSuccess && (
                <div className="text-xs text-emerald-400 bg-emerald-400/5 border border-emerald-400/10 p-2.5 rounded-lg">
                  {profileSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={savingProfile || newUsername.trim() === currentProfile.username}
                className="w-full py-2.5 bg-[#5288c1] hover:bg-[#6499d2] disabled:opacity-40 disabled:hover:bg-[#5288c1] text-white rounded-xl text-xs font-semibold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm"
              >
                {savingProfile ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Perubahan</span>
                )}
              </button>
            </form>

            {/* Account Metadata / Actions */}
            <div className="pt-2 space-y-4 border-t border-dashed border-slate-200 dark:border-kc-border">
              <div>
                <span className="block text-xs font-semibold text-kc-muted uppercase tracking-wider mb-1.5">
                  ID Pengguna
                </span>
                <div className={`flex items-center justify-between p-2.5 rounded-xl text-xs font-mono break-all ${
                  isDarkMode ? "bg-[#202b36]" : "bg-slate-100"
                }`}>
                  <span className="text-slate-400 select-all pr-2">{currentProfile.uid}</span>
                  <button
                    onClick={handleCopyUid}
                    type="button"
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-kc-sidebar text-[#5288c1] transition-colors shrink-0"
                    title="Salin ID"
                  >
                    {copiedUid ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-kc-muted uppercase tracking-wider mb-0.5">
                  Informasi Tambahan
                </span>
                <p className="text-xs text-kc-muted leading-relaxed">
                  Bergabung pada: <strong className="text-slate-300 dark:text-white font-medium">{getFormattedJoinDate()}</strong>
                </p>
                <p className="text-xs text-kc-muted leading-relaxed mt-1">
                  Status Akun: <span className="text-emerald-400 font-medium">Aktif</span>
                </p>
              </div>

              {currentProfile.role === "admin" && (
                <div className="pt-3 border-t border-dashed border-slate-200 dark:border-kc-border">
                  <span className="block text-xs font-semibold text-[#5288c1] uppercase tracking-wider mb-2">
                    Kontrol Administrator 🛠️
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAdminDashboardOpen(true);
                    }}
                    className="w-full py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/10"
                  >
                    <ShieldCheck size={14} />
                    <span>Buka Dashboard Admin</span>
                  </button>
                </div>
              )}

              <button
                onClick={handleLogoutClick}
                type="button"
                className="w-full py-2.5 border border-red-500/30 hover:bg-red-500/10 text-red-400 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
              >
                Keluar dari Akun
              </button>
            </div>
          </div>

          <div className={`p-3 text-center text-[10px] border-t shrink-0 ${
            isDarkMode ? "border-kc-border text-kc-muted" : "border-slate-200 text-slate-400"
          }`}>
            Koncoku v1.0.0 &bull; Pengaturan Profil
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      {isCreateGroupOpen && (
        <div className={`absolute inset-0 z-50 flex flex-col h-full overflow-hidden ${
          isDarkMode ? "bg-kc-sidebar text-[#f5f5f5]" : "bg-white text-slate-800"
        }`}>
          {/* Header */}
          <div className={`pt-[calc(1rem+env(safe-area-inset-top))] pb-4 px-4 flex items-center gap-3 border-b shrink-0 ${
            isDarkMode ? "border-kc-border bg-kc-sidebar" : "border-slate-200 bg-slate-50"
          }`}>
            <button
              onClick={() => {
                setIsCreateGroupOpen(false);
                setGroupName("");
                setGroupSearchQuery("");
                setGroupSearchResults([]);
                setSelectedGroupMembers([]);
                setGroupCreateError("");
              }}
              className={`p-1.5 rounded-lg transition-colors ${
                isDarkMode ? "hover:bg-[#202b36] text-slate-300" : "hover:bg-slate-200 text-slate-600"
              }`}
            >
              <ArrowLeft size={18} />
            </button>
            <h2 className="font-bold text-sm">Grup Baru</h2>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {groupCreateError && (
              <div className="text-xs text-red-400 bg-red-400/5 border border-red-400/10 p-2.5 rounded-lg mb-2">
                {groupCreateError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-kc-muted uppercase tracking-wider mb-1.5">
                Nama Grup
              </label>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Misal: Tim Sukses, Keluarga"
                className={`w-full px-3 py-2.5 text-xs rounded-xl focus:outline-none transition-all ${
                  isDarkMode
                    ? "bg-[#242f3d] text-white placeholder-kc-muted border border-transparent focus:border-[#5288c1]/40"
                    : "bg-slate-100 border border-slate-200 text-slate-800 placeholder-slate-400 focus:bg-white focus:border-[#5288c1]/40"
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-kc-muted uppercase tracking-wider mb-1.5">
                Anggota ({selectedGroupMembers.length})
              </label>
              {selectedGroupMembers.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {selectedGroupMembers.map(m => (
                    <div key={m.uid} className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] ${
                      isDarkMode ? "bg-[#5288c1]/20 text-[#5288c1]" : "bg-blue-100 text-blue-700"
                    }`}>
                      <span>@{m.username}</span>
                      <button onClick={() => handleToggleGroupMember(m)} className="hover:text-red-400"><X size={12} /></button>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handleGroupSearch} className="relative flex gap-1.5">
                <input
                  type="text"
                  placeholder="Cari username..."
                  value={groupSearchQuery}
                  onChange={(e) => setGroupSearchQuery(e.target.value)}
                  className={`w-full px-3 py-2 text-xs rounded-lg focus:outline-none transition-all ${
                    isDarkMode
                      ? "bg-[#242f3d] text-white placeholder-kc-muted"
                      : "bg-slate-100 border border-slate-200 text-slate-800 placeholder-slate-400"
                  }`}
                />
                <button
                  type="submit"
                  className="px-3 py-2 bg-[#2b5278] hover:bg-[#32618e] text-white rounded-lg text-xs font-semibold"
                >
                  Cari
                </button>
              </form>
              
              {groupSearchResults.length > 0 && (
                <div className={`mt-2 p-2 rounded-xl border ${
                  isDarkMode ? "bg-kc-bg/75 border-kc-border" : "bg-slate-50 border-slate-200"
                } max-h-40 overflow-y-auto`}>
                  {groupSearchResults.map(user => {
                    const isSelected = selectedGroupMembers.some(m => m.uid === user.uid);
                    return (
                      <button
                        key={user.uid}
                        onClick={() => handleToggleGroupMember(user)}
                        className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-colors ${
                          isDarkMode ? "hover:bg-[#202b36]" : "hover:bg-slate-100"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-[#5288c1]/10 flex items-center justify-center text-[#5288c1] text-[10px] uppercase font-bold">
                            {user.username.substring(0, 2)}
                          </div>
                          <span className="text-xs font-medium">@{user.username}</span>
                        </div>
                        {isSelected ? <Check size={14} className="text-emerald-400" /> : <div className="w-3.5 h-3.5 border rounded-sm opacity-30" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <button
              onClick={handleCreateGroup}
              disabled={isCreatingGroup || !groupName.trim() || selectedGroupMembers.length === 0}
              className="w-full mt-4 py-2.5 bg-[#5288c1] hover:bg-[#6499d2] disabled:opacity-40 text-white rounded-xl text-xs font-semibold flex justify-center items-center gap-2"
            >
              {isCreatingGroup ? <RefreshCw size={14} className="animate-spin" /> : null}
              <span>Buat Grup</span>
            </button>
          </div>
        </div>
      )}

      {/* Sidebar Header */}
      <div className={`pt-[calc(1rem+env(safe-area-inset-top))] pb-4 px-4 flex items-center justify-between border-b ${
        isDarkMode ? "border-kc-border bg-kc-sidebar" : "border-slate-200 bg-slate-50"
      }`}>
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-[#5288c1] flex items-center justify-center font-bold text-white text-sm uppercase shadow-sm">
            {currentProfile.username.substring(0, 2)}
          </div>
          <div className="flex flex-col">
            <span className="font-semibold text-sm">@{currentProfile.username}</span>
            <span className="text-[10px] text-[#5288c1] font-medium">Online</span>
          </div>
        </div>

        {/* Action icons */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setIsDarkMode(!isDarkMode)}
            className={`p-2 rounded-lg transition-colors ${
              isDarkMode ? "hover:bg-[#202b36] text-amber-400" : "hover:bg-slate-200 text-slate-600"
            }`}
            title={isDarkMode ? "Aktifkan Light Mode" : "Aktifkan Dark Mode"}
          >
            {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            onClick={() => setIsSettingsOpen(true)}
            className={`p-2 rounded-lg transition-colors ${
              isDarkMode ? "hover:bg-[#202b36] text-slate-300" : "hover:bg-slate-200 text-slate-600"
            }`}
            title="Pengaturan Akun"
          >
            <Settings size={18} />
          </button>
          <button
            onClick={handleLogoutClick}
            className={`p-2 rounded-lg transition-colors text-red-400 ${
              isDarkMode ? "hover:bg-[#202b36]" : "hover:bg-slate-200"
            }`}
            title="Keluar"
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="p-3">
        <form onSubmit={handleSearch} className="relative flex gap-1.5">
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-kc-muted pointer-events-none">
              <Search size={15} />
            </span>
            <input
              type="text"
              placeholder="Search username..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pl-9 pr-8 py-2 text-xs rounded-lg focus:outline-none transition-all ${
                isDarkMode
                  ? "bg-[#242f3d] text-white placeholder-kc-muted"
                  : "bg-slate-100 border border-slate-200 text-slate-800 placeholder-slate-400 focus:bg-white"
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchResult(null);
                  setSearchError("");
                }}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-kc-muted hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 bg-[#2b5278] hover:bg-[#32618e] text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors"
          >
            Cari
          </button>
        </form>

        {/* Search Results */}
        {(searching || searchResult || searchError) && (
          <div className={`mt-2 p-2.5 rounded-xl border transition-all ${
            isDarkMode ? "bg-kc-bg/75 border-kc-border" : "bg-slate-50 border-slate-200"
          }`}>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-kc-muted mb-2 flex items-center justify-between">
              <span>Hasil Pencarian</span>
              <button
                onClick={() => {
                  setSearchResult(null);
                  setSearchError("");
                  setSearchQuery("");
                }}
                className="hover:text-red-400"
              >
                <X size={10} />
              </button>
            </div>

            {searching && (
              <div className="flex items-center gap-2 text-xs text-kc-muted py-1">
                <RefreshCw size={12} className="animate-spin" />
                <span>Mencari...</span>
              </div>
            )}

            {searchError && (
              <div className="text-xs text-red-400 py-1">{searchError}</div>
            )}

            {searchResult && (
              <button
                onClick={() => handleSelectSearchResult(searchResult)}
                className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-colors ${
                  isDarkMode ? "hover:bg-[#202b36]" : "hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-[#5288c1]/10 flex items-center justify-center font-bold text-[#5288c1] text-xs uppercase">
                    {searchResult.username.substring(0, 2)}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold">@{searchResult.username}</span>
                    <span className="text-[9px] text-kc-muted">Klik untuk kirim pesan</span>
                  </div>
                </div>
                <MessageSquare size={14} className="text-[#5288c1]" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Chat List Area */}
      <div className="flex-1 overflow-y-auto px-2 space-y-1">
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-kc-muted">
            Obrolan Anda
          </span>
          <button
            type="button"
            onClick={() => setIsCreateGroupOpen(true)}
            className="text-[10px] font-semibold text-[#5288c1] hover:text-sky-400 flex items-center gap-1 uppercase"
          >
            + Grup Baru
          </button>
        </div>

        {/* 1. Global Chat (Always Pinned) */}
        <button
          onClick={() => setActiveChatId("global")}
          className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-all ${
            activeChatId === "global"
              ? "bg-kc-active text-white"
              : isDarkMode
              ? "hover:bg-[#202b36] text-slate-300"
              : "hover:bg-slate-100 text-slate-700"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold ${
              activeChatId === "global" ? "bg-white/10 text-white" : "bg-[#5288c1]/10 text-[#5288c1]"
            }`}>
              <Globe size={20} />
            </div>
            <div className="flex flex-col">
              <span className="font-semibold text-sm">Global Chat Room</span>
              <span className={`text-[11px] truncate w-44 ${
                activeChatId === "global" ? "text-sky-100" : "text-kc-muted"
              }`}>
                Ruang obrolan publik terbuka
              </span>
            </div>
          </div>
        </button>

        {/* 2. Private & Group Chats List */}
        {chats
          .filter((chat) => chat.chatId !== "global")
          .map((chat) => {
            let chatName = "Grup";
            let chatIcon = "GR";
            let iconColor = "bg-purple-500/10 text-purple-400";

            if (chat.type === "group") {
              chatName = chat.name || "Grup Obrolan";
              chatIcon = chatName.substring(0, 2);
              iconColor = "bg-emerald-500/10 text-emerald-500";
            } else {
              const otherUid = chat.participants.find((p) => p !== currentProfile.uid);
              chatName = otherUid ? userCache[otherUid] || "Memuat..." : "Pengguna";
              chatIcon = chatName.substring(0, 2);
            }

            const isActive = activeChatId === chat.chatId;

            // Formatted timestamp
            let timeString = "";
            if (chat.lastMessageTime) {
              const date = new Date(chat.lastMessageTime.seconds * 1000);
              timeString = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            }

            return (
              <button
                key={chat.chatId}
                onClick={() => setActiveChatId(chat.chatId)}
                className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-all ${
                  isActive
                    ? "bg-kc-active text-white"
                    : isDarkMode
                    ? "hover:bg-[#202b36] text-slate-300"
                    : "hover:bg-slate-100 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-3 w-4/5">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold uppercase ${
                    isActive ? "bg-white/10 text-white" : iconColor
                  }`}>
                    {chatIcon}
                  </div>
                  <div className="flex flex-col w-3/4">
                    <span className="font-semibold text-sm truncate">
                      {chat.type === "group" ? chatName : `@${chatName}`}
                    </span>
                    <span className={`text-[11px] truncate ${
                      isActive ? "text-sky-100" : "text-kc-muted"
                    }`}>
                      {chat.lastMessageText || "Percakapan baru"}
                    </span>
                  </div>
                </div>
                {timeString && (
                  <span className={`text-[9px] self-start mt-1 ${
                    isActive ? "text-sky-100" : "text-kc-muted"
                  }`}>
                    {timeString}
                  </span>
                )}
              </button>
            );
          })}

        {chats.filter((c) => c.chatId !== "global").length === 0 && (
          <div className="text-center py-8 text-xs text-kc-muted px-2">
            Tidak ada obrolan. Gunakan pencarian atau buat grup baru.
          </div>
        )}
      </div>

      {/* Connection Mode indicator */}
      <div className={`p-2 text-center text-[10px] border-t ${
        isDarkMode ? "border-kc-border text-kc-muted" : "border-slate-200 text-slate-400"
      }`}>
        Real-time Mode Terkoneksi &bull; Supabase Aktif
      </div>
    </div>
  );
}

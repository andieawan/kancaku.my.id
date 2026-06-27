import React, { useState, useEffect } from "react";
import { supabase } from "../supabase";
import { UserProfile, Chat, Message } from "../types";
import { 
  Users, 
  MessageSquare, 
  Search, 
  Edit2, 
  Trash2, 
  X, 
  Check, 
  ShieldAlert,
  ShieldCheck,
  ChevronRight, 
  ArrowLeft, 
  Calendar,
  Globe,
  User,
  RefreshCw,
  Edit3,
  Settings,
  Image as ImageIcon
} from "lucide-react";

interface AdminDashboardProps {
  currentProfile: UserProfile;
  onClose: () => void;
  isDarkMode: boolean;
}

export default function AdminDashboard({ currentProfile, onClose, isDarkMode }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<"users" | "content" | "settings">("users");
  const [loading, setLoading] = useState<boolean>(false);
  
  // Users management states
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [searchUserQuery, setSearchUserQuery] = useState<string>("");
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingUsername, setEditingUsername] = useState<string>("");
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [userActionError, setUserActionError] = useState<string | null>(null);
  const [userActionSuccess, setUserActionSuccess] = useState<string | null>(null);

  // Content/Chats management states
  const [chatsList, setChatsList] = useState<Chat[]>([]);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [selectedChatName, setSelectedChatName] = useState<string>("");
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageText, setEditingMessageText] = useState<string>("");
  const [contentActionSuccess, setContentActionSuccess] = useState<string | null>(null);
  const [contentActionError, setContentActionError] = useState<string | null>(null);

  // Settings management states
  const [pwaIcon, setPwaIcon] = useState<string>("");
  const [settingsActionSuccess, setSettingsActionSuccess] = useState<string | null>(null);
  const [settingsActionError, setSettingsActionError] = useState<string | null>(null);
  
  useEffect(() => {
    fetchUsers();
    fetchChats();
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const { data, error } = await supabase
        .from("settings")
        .select("key, value")
        .eq("key", "pwa_icon")
        .maybeSingle();
      if (!error && data) {
        setPwaIcon(data.value);
      }
    } catch (err) {
      console.warn("Could not fetch settings", err);
    }
  };

  // 1. FETCH DATA FUNCTIONS
  const fetchUsers = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("users")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;

      if (data) {
        const mapped: UserProfile[] = data.map((u: any) => ({
          uid: u.id,
          username: u.username,
          createdAt: u.created_at,
          role: u.role || (localStorage.getItem(`admin_override_${u.id}`) === "true" || u.username === "admin" ? "admin" : "user")
        }));
        setUsersList(mapped);
      }
    } catch (err: any) {
      console.error("Error fetching users:", err);
      setUserActionError("Gagal mengambil data pengguna: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchChats = async () => {
    try {
      const { data, error } = await supabase
        .from("chats")
        .select("*")
        .order("last_message_time", { ascending: false });

      if (error) throw error;

      if (data) {
        const mapped: Chat[] = data.map((c: any) => ({
          chatId: c.chat_id,
          type: c.type,
          name: c.name,
          createdBy: c.created_by,
          participants: c.participants,
          lastMessageText: c.last_message_text,
          lastMessageTime: c.last_message_time
        }));
        setChatsList(mapped);
      }
    } catch (err: any) {
      console.error("Error fetching chats:", err);
    }
  };

  const fetchMessagesForChat = async (chatId: string) => {
    try {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("chat_id", chatId)
        .order("timestamp", { ascending: true });

      if (error) throw error;
      if (data) {
        setChatMessages(data);
      }
    } catch (err: any) {
      console.error("Error fetching messages:", err);
      setContentActionError("Gagal mengambil riwayat pesan: " + err.message);
    }
  };

  const [confirmationDialog, setConfirmationDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // 2. USER MANAGEMENT ACTIONS
  const handleToggleAdminRole = async (user: UserProfile) => {
    if (currentProfile.username !== "cs_0") {
      setUserActionError("Hanya akun Admin Utama (cs_0) yang dapat mengubah role admin.");
      return;
    }
    if (user.username === "cs_0") {
      setUserActionError("Role Admin Utama tidak dapat diubah.");
      return;
    }
    const newRole = user.role === "admin" ? "user" : "admin";
    
    setConfirmationDialog({
      isOpen: true,
      title: "Konfirmasi Role",
      message: `Apakah Anda yakin ingin mengubah role @${user.username} menjadi ${newRole.toUpperCase()}?`,
      onConfirm: async () => {
        setConfirmationDialog(null);
        try {
          const { error } = await supabase
            .from("users")
            .update({ role: newRole })
            .eq("id", user.uid);
          
          if (error) throw error;
          
          setUserActionSuccess(`Role @${user.username} berhasil diubah menjadi ${newRole.toUpperCase()}.`);
          fetchUsers();
        } catch (err: any) {
          console.error("Error toggling admin role:", err);
          setUserActionError("Gagal mengubah role admin: " + err.message);
        }
      }
    });
  };

  const handleEditUserClick = (user: UserProfile) => {
    setEditingUserId(user.uid);
    setEditingUsername(user.username);
    setUserActionError(null);
    setUserActionSuccess(null);
  };

  const handleSaveUserEdit = async (uid: string) => {
    const trimmed = editingUsername.trim().toLowerCase();
    if (trimmed.length < 3) {
      setUserActionError("Username harus minimal 3 karakter");
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
      setUserActionError("Username hanya boleh huruf, angka, dan underscore (_)");
      return;
    }

    try {
      const { error } = await supabase
        .from("users")
        .update({ username: trimmed })
        .eq("id", uid);

      if (error) throw error;

      setUserActionSuccess(`Username berhasil diubah menjadi @${trimmed}!`);
      setEditingUserId(null);
      fetchUsers();
    } catch (err: any) {
      console.error("Error updating user:", err);
      setUserActionError("Gagal mengupdate pengguna: " + err.message);
    }
  };

  const handleDeleteUserClick = (user: UserProfile) => {
    if (user.uid === currentProfile.uid) {
      setUserActionError("Anda tidak dapat menghapus akun Anda sendiri!");
      return;
    }
    if (user.username === "cs_0") {
      setUserActionError("Akun cs_0 adalah Admin Utama dan tidak dapat dihapus!");
      return;
    }
    setDeletingUserId(user.uid);
    setUserActionError(null);
    setUserActionSuccess(null);
  };

  const handleConfirmDeleteUser = async () => {
    if (!deletingUserId) return;
    try {
      // Delete user profile from 'users' table.
      // cascade deletes will handle their messages because messages and chats depend on users.
      const { error } = await supabase
        .from("users")
        .delete()
        .eq("id", deletingUserId);

      if (error) throw error;

      setUserActionSuccess("Pengguna berhasil dihapus secara permanen!");
      setDeletingUserId(null);
      fetchUsers();
      fetchChats();
    } catch (err: any) {
      console.error("Error deleting user:", err);
      setUserActionError("Gagal menghapus pengguna: " + err.message);
    }
  };

  // 3. CONTENT & CHAT ACTIONS
  const handleDeleteChat = async (chatId: string) => {
    setConfirmationDialog({
      isOpen: true,
      title: "Konfirmasi Hapus",
      message: "Apakah Anda yakin ingin menghapus obrolan ini secara keseluruhan? Tindakan ini akan menghapus semua pesan di dalamnya untuk kedua belah pihak secara permanen.",
      onConfirm: async () => {
        setConfirmationDialog(null);
        try {
          const { error } = await supabase
            .from("chats")
            .delete()
            .eq("chat_id", chatId);

          if (error) throw error;

          setContentActionSuccess("Obrolan beserta seluruh pesannya berhasil dihapus!");
          setSelectedChatId(null);
          fetchChats();
        } catch (err: any) {
          console.error("Error deleting chat:", err);
          setContentActionError("Gagal menghapus obrolan: " + err.message);
        }
      }
    });
  };

  const handleSelectChatForInspection = (chat: Chat) => {
    setSelectedChatId(chat.chatId);
    let name = chat.type === "global" ? "Global Chat Room" : `Private Chat: ${chat.chatId}`;
    setSelectedChatName(name);
    fetchMessagesForChat(chat.chatId);
    setContentActionSuccess(null);
    setContentActionError(null);
  };

  const handleDeleteIndividualMessage = async (msgId: string) => {
    setConfirmationDialog({
      isOpen: true,
      title: "Konfirmasi Hapus",
      message: "Hapus pesan ini secara permanen?",
      onConfirm: async () => {
        setConfirmationDialog(null);
        try {
          const { error } = await supabase
            .from("messages")
            .delete()
            .eq("id", msgId);

          if (error) throw error;

          setContentActionSuccess("Pesan berhasil dihapus!");
          if (selectedChatId) {
            fetchMessagesForChat(selectedChatId);
          }
        } catch (err: any) {
          console.error("Error deleting individual message:", err);
          setContentActionError("Gagal menghapus pesan: " + err.message);
        }
      }
    });
  };

  const handleStartEditMessage = (msg: any) => {
    setEditingMessageId(msg.id);
    setEditingMessageText(msg.text);
  };

  const handleSaveMessageEdit = async (msgId: string) => {
    if (!editingMessageText.trim()) return;
    try {
      const { error } = await supabase
        .from("messages")
        .update({ text: editingMessageText })
        .eq("id", msgId);

      if (error) throw error;

      setContentActionSuccess("Pesan berhasil diperbarui!");
      setEditingMessageId(null);
      if (selectedChatId) {
        fetchMessagesForChat(selectedChatId);
      }
    } catch (err: any) {
      console.error("Error updating message:", err);
      setContentActionError("Gagal memperbarui pesan: " + err.message);
    }
  };

  // Helper formatting join date
  const formatDate = (isoString: string) => {
    try {
      const date = new Date(isoString);
      return date.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric"
      });
    } catch (e) {
      return "Baru bergabung";
    }
  };

  const filteredUsers = usersList.filter(user => 
    user.username.toLowerCase().includes(searchUserQuery.toLowerCase()) ||
    user.uid.toLowerCase().includes(searchUserQuery.toLowerCase())
  );

  // Settings Handlers
  const handlePwaIconUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 1024 * 1024) { // 1MB max
      setSettingsActionError("Ukuran file terlalu besar (Maks 1MB)");
      return;
    }

    const reader = new FileReader();
    reader.onload = async (e) => {
      const base64Data = e.target?.result as string;
      setPwaIcon(base64Data);
      setSettingsActionError(null);
      setSettingsActionSuccess(null);
      try {
        const { error } = await supabase
          .from("settings")
          .upsert({ key: "pwa_icon", value: base64Data });

        if (error) throw error;
        setSettingsActionSuccess("PWA Icon berhasil diperbarui! Silahkan muat ulang aplikasi Anda.");
        window.dispatchEvent(new CustomEvent('pwaIconUpdated', { detail: base64Data }));
      } catch (err: any) {
        console.warn("Error saving PWA icon:", err);
        if (err.code === "42P01" || err.message?.includes("relation") || err.message?.includes("does not exist")) {
           setSettingsActionError("Gagal menyimpan: Tabel 'settings' belum dibuat. Silahkan jalankan kode SQL pada file supabase_schema.sql di Supabase SQL Editor Anda.");
        } else {
           setSettingsActionError("Gagal menyimpan icon: " + (err.message || "Unknown error"));
        }
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className={`fixed inset-0 z-[100] flex flex-col h-full w-full overflow-hidden ${
      isDarkMode ? "bg-kc-bg text-[#f5f5f5]" : "bg-slate-50 text-slate-800"
    }`}>
      {/* Header Panel */}
      <div className={`pt-[calc(1.25rem+env(safe-area-inset-top))] pb-4 px-4 border-b shrink-0 flex items-center justify-between ${
        isDarkMode ? "border-kc-border bg-kc-sidebar" : "border-slate-200 bg-white"
      }`}>
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className={`p-2 rounded-xl transition-colors ${
              isDarkMode ? "hover:bg-[#202b36] text-slate-300" : "hover:bg-slate-100 text-slate-600"
            }`}
            title="Keluar Dashboard"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-md bg-[#5288c1]/10 text-[#5288c1]">
                <ShieldAlert size={16} />
              </span>
              <h1 className="font-bold text-base tracking-tight">Koncoku Admin Panel</h1>
            </div>
            <p className="text-[10px] text-kc-muted">Masuk sebagai: @{currentProfile.username} ({currentProfile.role})</p>
          </div>
        </div>

        {/* Sync Button */}
        <button
          onClick={() => {
            fetchUsers();
            fetchChats();
            if (selectedChatId) fetchMessagesForChat(selectedChatId);
          }}
          className={`p-2 rounded-xl border flex items-center justify-center transition-all ${
            isDarkMode ? "border-kc-border hover:bg-[#202b36] text-slate-300" : "border-slate-200 hover:bg-slate-100 text-slate-600"
          }`}
          title="Sinkronisasi Data"
        >
          <RefreshCw size={16} />
        </button>
      </div>

      {/* Tabs Switcher */}
      <div className={`px-4 py-2 border-b flex gap-2 shrink-0 ${
        isDarkMode ? "border-kc-border/60 bg-kc-sidebar/40" : "border-slate-200 bg-slate-100/50"
      }`}>
        <button
          onClick={() => {
            setActiveTab("users");
            setSelectedChatId(null);
          }}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
            activeTab === "users"
              ? "bg-[#5288c1] text-white shadow-md shadow-[#5288c1]/10"
              : isDarkMode
              ? "text-slate-400 hover:bg-[#202b36] hover:text-slate-200"
              : "text-slate-600 hover:bg-slate-200 hover:text-slate-800"
          }`}
        >
          <Users size={14} />
          <span>Kelola Pengguna ({usersList.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("content")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
            activeTab === "content"
              ? "bg-[#5288c1] text-white shadow-md shadow-[#5288c1]/10"
              : isDarkMode
              ? "text-slate-400 hover:bg-[#202b36] hover:text-slate-200"
              : "text-slate-600 hover:bg-slate-200 hover:text-slate-800"
          }`}
        >
          <MessageSquare size={14} />
          <span>Kelola Obrolan & Isi ({chatsList.length})</span>
        </button>
        <button
          onClick={() => setActiveTab("settings")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
            activeTab === "settings"
              ? "bg-[#5288c1] text-white shadow-md shadow-[#5288c1]/10"
              : isDarkMode
              ? "text-slate-400 hover:bg-[#202b36] hover:text-slate-200"
              : "text-slate-600 hover:bg-slate-200 hover:text-slate-800"
          }`}
        >
          <Settings size={14} />
          <span>Pengaturan App</span>
        </button>
      </div>

      {/* Main Panel Content (Scrollable) */}
      <div className="flex-1 overflow-hidden flex flex-col md:flex-row">
        
        {/* TAB 1: USERS MANAGEMENT */}
        {activeTab === "users" && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            {/* Search Bar & Alerts */}
            <div className="p-4 space-y-3 shrink-0">
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-kc-muted">
                  <Search size={16} />
                </span>
                <input
                  type="text"
                  placeholder="Cari pengguna berdasarkan username atau UID..."
                  value={searchUserQuery}
                  onChange={(e) => setSearchUserQuery(e.target.value)}
                  className={`w-full pl-9 pr-4 py-2.5 text-xs rounded-xl focus:outline-none transition-all ${
                    isDarkMode
                      ? "bg-[#242f3d] border border-transparent text-white placeholder-kc-muted focus:border-[#5288c1]/40"
                      : "bg-white border border-slate-200 text-slate-800 placeholder-slate-400 focus:border-[#5288c1]/40"
                  }`}
                />
              </div>

              {userActionError && (
                <div className="text-xs text-red-400 bg-red-400/5 border border-red-400/10 p-3 rounded-xl flex justify-between items-center">
                  <span>{userActionError}</span>
                  <button onClick={() => setUserActionError(null)} className="text-red-400/60 hover:text-red-400"><X size={14} /></button>
                </div>
              )}

              {userActionSuccess && (
                <div className="text-xs text-emerald-400 bg-emerald-400/5 border border-emerald-400/10 p-3 rounded-xl flex justify-between items-center">
                  <span>{userActionSuccess}</span>
                  <button onClick={() => setUserActionSuccess(null)} className="text-emerald-400/60 hover:text-emerald-400"><X size={14} /></button>
                </div>
              )}
            </div>

            {/* Users List Grid */}
            <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-3">
              {loading && filteredUsers.length === 0 ? (
                <div className="flex items-center justify-center py-12 text-kc-muted text-xs">
                  <RefreshCw size={14} className="animate-spin text-[#5288c1] mr-2" />
                  Memuat daftar pengguna...
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="text-center py-12 text-kc-muted text-xs">
                  Tidak ada pengguna ditemukan untuk "{searchUserQuery}"
                </div>
              ) : (
                filteredUsers.map((user) => {
                  const isEditing = editingUserId === user.uid;
                  const isMe = user.uid === currentProfile.uid;

                  return (
                    <div
                      key={user.uid}
                      className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors ${
                        isDarkMode
                          ? "bg-kc-sidebar border-kc-border/60 hover:bg-[#242f3d]"
                          : "bg-white border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-400 to-[#5288c1] flex items-center justify-center font-bold text-white text-sm uppercase shrink-0">
                          {user.username.substring(0, 2).toUpperCase()}
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-kc-muted">@</span>
                                <input
                                  type="text"
                                  value={editingUsername}
                                  onChange={(e) => setEditingUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""))}
                                  className={`px-2 py-1 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-[#5288c1] ${
                                    isDarkMode ? "bg-[#182533] text-white border-kc-border" : "bg-slate-100 border-slate-300"
                                  }`}
                                />
                                <button
                                  onClick={() => handleSaveUserEdit(user.uid)}
                                  className="p-1 rounded bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30"
                                  title="Simpan Username"
                                >
                                  <Check size={12} />
                                </button>
                                <button
                                  onClick={() => setEditingUserId(null)}
                                  className="p-1 rounded bg-red-500/20 text-red-400 hover:bg-red-500/30"
                                  title="Batal"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ) : (
                              <>
                                <span className="font-bold text-sm">@{user.username}</span>
                                {user.role === "admin" && (
                                  <span className="text-[9px] font-semibold py-0.5 px-1.5 rounded-md bg-[#5288c1]/10 text-[#5288c1] border border-[#5288c1]/20">
                                    ADMIN
                                  </span>
                                )}
                                {isMe && (
                                  <span className="text-[9px] font-semibold py-0.5 px-1.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                    SAYA
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-kc-muted font-mono">
                            <span>UID: {user.uid}</span>
                            <span className="flex items-center gap-1 text-[10px] text-kc-muted">
                              <Calendar size={10} />
                              Gabung: {formatDate(user.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* User actions */}
                      <div className="flex items-center gap-2 self-end sm:self-auto border-t sm:border-t-0 pt-2.5 sm:pt-0">
                        {currentProfile.username === "cs_0" && user.username !== "cs_0" && (
                          <button
                            onClick={() => handleToggleAdminRole(user)}
                            className={`p-2 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              user.role === "admin"
                                ? "bg-amber-500/10 hover:bg-amber-500/20 text-amber-500"
                                : isDarkMode ? "bg-[#242f3d] hover:bg-[#2e3b4d] text-[#5288c1]" : "bg-blue-50 hover:bg-blue-100 text-blue-600"
                            }`}
                            title={user.role === "admin" ? "Cabut akses Admin" : "Jadikan Admin"}
                          >
                            <ShieldCheck size={13} />
                            <span className="hidden sm:inline">{user.role === "admin" ? "Cabut Admin" : "Jadikan Admin"}</span>
                          </button>
                        )}
                        {!isEditing && (
                          <button
                            onClick={() => handleEditUserClick(user)}
                            className={`p-2 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              isDarkMode
                                ? "bg-[#242f3d] hover:bg-[#2e3b4d] text-slate-300"
                                : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                            }`}
                            title="Edit Username"
                          >
                            <Edit2 size={13} />
                            <span className="hidden sm:inline">Ubah</span>
                          </button>
                        )}

                        <button
                          onClick={() => handleDeleteUserClick(user)}
                          disabled={isMe || user.username === "cs_0"}
                          className={`p-2 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${
                            isMe || user.username === "cs_0"
                              ? "opacity-30 cursor-not-allowed" 
                              : "bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                          }`}
                          title={user.username === "cs_0" ? "Admin Utama tidak dapat dihapus" : "Hapus Pengguna Selamanya"}
                        >
                          <Trash2 size={13} />
                          <span className="hidden sm:inline">Hapus</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* DELETE USER CONFIRMATION OVERLAY */}
            {deletingUserId && (
              <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                <div className={`w-full max-w-sm rounded-2xl p-5 shadow-2xl border text-center transition-all ${
                  isDarkMode ? "bg-[#182533] border-kc-border text-white" : "bg-white border-slate-200 text-slate-800"
                }`}>
                  <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center mx-auto mb-3 border border-red-500/20">
                    <Trash2 size={22} />
                  </div>
                  <h3 className="font-bold text-sm mb-1.5">Hapus Pengguna Secara Permanen?</h3>
                  <p className="text-xs text-kc-muted leading-relaxed mb-5">
                    <strong>Peringatan keras!</strong> Tindakan ini tidak dapat dibatalkan. Menghapus akun ini akan menghapus profil mereka dari database dan secara otomatis memicu penghapusan (cascade delete) atas seluruh pesan dan riwayat obrolan yang melibatkan pengguna tersebut.
                  </p>
                  <div className="flex gap-3">
                    <button
                      onClick={() => setDeletingUserId(null)}
                      className={`flex-1 py-2 text-xs font-semibold rounded-xl border cursor-pointer transition-all ${
                        isDarkMode
                          ? "bg-transparent border-kc-border hover:bg-[#202b36] text-slate-300"
                          : "bg-white border-slate-200 hover:bg-slate-100 text-slate-600"
                      }`}
                    >
                      Batal
                    </button>
                    <button
                      onClick={handleConfirmDeleteUser}
                      className="flex-1 py-2 text-xs font-semibold bg-red-500 hover:bg-red-600 text-white rounded-xl shadow-md cursor-pointer transition-all"
                    >
                      Ya, Hapus
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CONTENT & CHATS MANAGEMENT */}
        {activeTab === "content" && (
          <div className="flex-1 flex flex-col md:flex-row h-full overflow-hidden">
            
            {/* Left Column: Chats List */}
            <div className={`w-full md:w-80 border-r flex flex-col h-full overflow-hidden ${
              selectedChatId ? "hidden md:flex" : "flex"
            } ${isDarkMode ? "border-kc-border/60" : "border-slate-200"}`}>
              <div className="p-4 border-b shrink-0">
                <h3 className="font-bold text-xs uppercase tracking-wider text-kc-muted">Daftar Room Obrolan</h3>
                <p className="text-[10px] text-kc-muted">Pilih room chat untuk melihat & mengedit isinya</p>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {chatsList.length === 0 ? (
                  <div className="text-center py-8 text-kc-muted text-xs">Belum ada obrolan aktif.</div>
                ) : (
                  chatsList.map((chat) => {
                    const isSelected = selectedChatId === chat.chatId;
                    const isGlobal = chat.type === "global";
                    return (
                      <div
                        key={chat.chatId}
                        onClick={() => handleSelectChatForInspection(chat)}
                        className={`p-3 rounded-xl cursor-pointer transition-all flex flex-col gap-1 ${
                          isSelected
                            ? "bg-[#5288c1] text-white"
                            : isDarkMode
                            ? "hover:bg-[#242f3d] text-slate-200"
                            : "hover:bg-slate-100 text-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 font-bold text-xs">
                            {isGlobal ? <Globe size={12} /> : chat.type === "group" ? <User size={12} className="text-emerald-400" /> : <User size={12} />}
                            <span className="truncate max-w-[120px]">
                              {isGlobal ? "Global Chat Room" : chat.type === "group" ? chat.name : chat.chatId}
                            </span>
                          </div>
                          <span className={`text-[8px] px-1 py-0.5 rounded uppercase font-bold ${
                            isGlobal
                              ? "bg-sky-500/20 text-sky-400"
                              : chat.type === "group"
                              ? "bg-emerald-500/20 text-emerald-400"
                              : "bg-indigo-500/20 text-indigo-400"
                          }`}>
                            {chat.type}
                          </span>
                        </div>
                        {chat.lastMessageText && (
                          <p className={`text-[10px] truncate max-w-[200px] ${
                            isSelected ? "text-sky-100" : "text-kc-muted"
                          }`}>
                            {chat.lastMessageText}
                          </p>
                        )}
                        <div className="flex justify-between items-center mt-1 pt-1.5 border-t border-black/5 dark:border-white/5">
                          <span className={`text-[8px] ${isSelected ? "text-sky-100" : "text-kc-muted"}`}>
                            {chat.participants ? `${chat.participants.length} Anggota` : ""}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteChat(chat.chatId);
                            }}
                            className={`p-1 rounded text-red-400 hover:bg-red-500/10`}
                            title="Hapus Obrolan & Semua Pesan"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Column: Selected Chat Messages History */}
            <div className={`flex-1 flex flex-col h-full overflow-hidden ${
              !selectedChatId ? "hidden md:flex items-center justify-center p-8 text-center" : "flex"
            }`}>
              
              {!selectedChatId ? (
                <div className="opacity-60 space-y-2 max-w-sm">
                  <div className="w-12 h-12 rounded-xl bg-[#5288c1]/10 text-[#5288c1] flex items-center justify-center mx-auto mb-3">
                    <MessageSquare size={24} />
                  </div>
                  <h3 className="font-semibold text-sm">Tidak Ada Room Terpilih</h3>
                  <p className="text-xs text-kc-muted leading-relaxed">
                    Pilih salah satu room obrolan dari daftar sebelah kiri untuk memeriksa riwayat isi pesan, melakukan edit pesan, atau menghapus pesan individual.
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col h-full overflow-hidden">
                  
                  {/* Chat Inspection Header */}
                  <div className={`p-4 border-b shrink-0 flex items-center justify-between ${
                    isDarkMode ? "border-kc-border bg-kc-sidebar/40" : "border-slate-200 bg-white"
                  }`}>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setSelectedChatId(null)}
                        className="p-1.5 rounded-lg md:hidden hover:bg-slate-100 dark:hover:bg-[#202b36] transition-colors mr-1"
                      >
                        <ArrowLeft size={16} />
                      </button>
                      <div>
                        <h4 className="font-bold text-xs truncate max-w-[200px] sm:max-w-[300px]">
                          Riwayat Room: {selectedChatName}
                        </h4>
                        <p className="text-[9px] text-kc-muted">ID Obrolan: {selectedChatId}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => fetchMessagesForChat(selectedChatId)}
                      className="p-1 rounded text-xs text-[#5288c1] hover:underline"
                    >
                      Segarkan Isi
                    </button>
                  </div>

                  {/* Actions Alerts */}
                  <div className="px-4 pt-3 shrink-0 space-y-2">
                    {contentActionSuccess && (
                      <div className="text-[11px] text-emerald-400 bg-emerald-400/5 border border-emerald-400/10 p-2 rounded-lg flex justify-between items-center">
                        <span>{contentActionSuccess}</span>
                        <button onClick={() => setContentActionSuccess(null)} className="text-emerald-400/60 hover:text-emerald-400"><X size={12} /></button>
                      </div>
                    )}
                    {contentActionError && (
                      <div className="text-[11px] text-red-400 bg-red-400/5 border border-red-400/10 p-2 rounded-lg flex justify-between items-center">
                        <span>{contentActionError}</span>
                        <button onClick={() => setContentActionError(null)} className="text-red-400/60 hover:text-red-400"><X size={12} /></button>
                      </div>
                    )}
                  </div>

                  {/* Messages Feed */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                    {chatMessages.length === 0 ? (
                      <div className="text-center py-12 text-kc-muted text-xs">Belum ada pesan di room ini.</div>
                    ) : (
                      chatMessages.map((msg) => {
                        const isMessageEditing = editingMessageId === msg.id;
                        
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col items-start`}
                          >
                            <span className="text-[10px] font-semibold text-[#5288c1] mb-0.5 ml-1">
                              @{msg.sender_name} (UID: {msg.sender_id})
                            </span>
                            
                            <div className={`p-3 rounded-xl text-xs max-w-full relative group shadow-sm flex flex-col gap-2 ${
                              isDarkMode ? "bg-[#202b36] text-white" : "bg-white border border-slate-200 text-slate-800"
                            }`}>
                              {isMessageEditing ? (
                                <div className="flex flex-col gap-2 min-w-[200px]">
                                  <textarea
                                    value={editingMessageText}
                                    onChange={(e) => setEditingMessageText(e.target.value)}
                                    rows={2}
                                    className={`w-full p-2 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-[#5288c1] ${
                                      isDarkMode ? "bg-[#182533] text-white border-kc-border" : "bg-slate-50 border-slate-300"
                                    }`}
                                  />
                                  <div className="flex gap-1.5 self-end">
                                    <button
                                      onClick={() => handleSaveMessageEdit(msg.id)}
                                      className="py-1 px-2 text-[10px] font-semibold bg-emerald-500 text-white rounded"
                                    >
                                      Simpan
                                    </button>
                                    <button
                                      onClick={() => setEditingMessageId(null)}
                                      className="py-1 px-2 text-[10px] font-semibold bg-slate-500 text-white rounded"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="whitespace-pre-wrap leading-relaxed pr-6">{msg.text}</p>
                              )}

                              <div className="flex justify-between items-center gap-6 mt-1 border-t border-black/5 dark:border-white/5 pt-1.5 text-[9px] text-kc-muted font-mono">
                                <span>{new Date(msg.timestamp).toLocaleString()}</span>
                                
                                {!isMessageEditing && (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      onClick={() => handleStartEditMessage(msg)}
                                      className="p-1 rounded text-blue-400 hover:bg-blue-500/10 flex items-center gap-0.5"
                                      title="Edit Isi Pesan"
                                    >
                                      <Edit3 size={11} />
                                      <span>Edit</span>
                                    </button>
                                    <button
                                      onClick={() => handleDeleteIndividualMessage(msg.id)}
                                      className="p-1 rounded text-red-400 hover:bg-red-500/10 flex items-center gap-0.5"
                                      title="Hapus Pesan Individual"
                                    >
                                      <Trash2 size={11} />
                                      <span>Hapus</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                </div>
              )}

            </div>

          </div>
        )}

        {/* TAB 3: SETTINGS */}
        {activeTab === "settings" && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <div className="p-4 md:p-6 overflow-y-auto w-full max-w-4xl mx-auto space-y-6">
              
              {/* Alerts */}
              {settingsActionError && (
                <div className="text-xs text-red-400 bg-red-400/5 border border-red-400/10 p-3 rounded-xl flex justify-between items-center">
                  <span>{settingsActionError}</span>
                  <button onClick={() => setSettingsActionError(null)} className="text-red-400/60 hover:text-red-400"><X size={14} /></button>
                </div>
              )}
              {settingsActionSuccess && (
                <div className="text-xs text-emerald-400 bg-emerald-400/5 border border-emerald-400/10 p-3 rounded-xl flex justify-between items-center">
                  <span>{settingsActionSuccess}</span>
                  <button onClick={() => setSettingsActionSuccess(null)} className="text-emerald-400/60 hover:text-emerald-400"><X size={14} /></button>
                </div>
              )}

              {/* PWA Settings */}
              <div className={`p-5 rounded-2xl border ${
                isDarkMode ? "bg-kc-sidebar border-kc-border" : "bg-white border-slate-200"
              }`}>
                <h3 className="font-bold text-sm mb-1 flex items-center gap-2">
                  <ImageIcon size={16} className="text-[#5288c1]" />
                  <span>Ikon PWA Aplikasi</span>
                </h3>
                <p className="text-xs text-kc-muted mb-4 leading-relaxed">
                  Ikon ini akan muncul saat pengguna menginstal Koncoku ke layar utama mereka. Gunakan gambar berbentuk persegi (1:1), direkomendasikan ukuran 512x512 piksel, format PNG/JPG maks 1MB.
                </p>

                <div className="flex flex-col sm:flex-row gap-6 items-start sm:items-center">
                  <div className={`w-24 h-24 shrink-0 rounded-2xl border-2 flex items-center justify-center shadow-lg overflow-hidden ${
                    isDarkMode ? "border-kc-border bg-[#17212b]" : "border-slate-200 bg-slate-50"
                  }`}>
                    {pwaIcon ? (
                      <img src={pwaIcon} alt="PWA Icon Preview" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon size={32} className="text-kc-muted/30" />
                    )}
                  </div>
                  <div className="flex flex-col gap-2 flex-1">
                    <label className={`w-max px-4 py-2 rounded-xl text-xs font-semibold shadow-sm cursor-pointer transition-colors flex items-center gap-2 ${
                      isDarkMode
                        ? "bg-[#242f3d] hover:bg-[#2e3b4d] text-[#5288c1] border border-[#5288c1]/20"
                        : "bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200"
                    }`}>
                      <Edit3 size={14} />
                      <span>{pwaIcon ? "Ubah Ikon" : "Pilih Ikon"}</span>
                      <input 
                        type="file" 
                        accept="image/png, image/jpeg, image/jpg" 
                        className="hidden" 
                        onChange={handlePwaIconUpload}
                      />
                    </label>
                  </div>
                </div>
              </div>

            </div>
          </div>
        )}

      </div>
      {confirmationDialog && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className={`p-5 rounded-2xl w-full max-w-xs ${isDarkMode ? "bg-[#17212b]" : "bg-white"}`}>
            <h3 className={`text-sm font-semibold mb-3 ${isDarkMode ? "text-white" : "text-slate-800"}`}>{confirmationDialog.title}</h3>
            <p className={`text-xs mb-5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>{confirmationDialog.message}</p>
            <div className="flex gap-3">
              <button 
                onClick={() => setConfirmationDialog(null)}
                className={`flex-1 py-2 text-xs font-semibold rounded-xl transition-colors ${isDarkMode ? "bg-[#202b36] hover:bg-[#2b3844] text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-700"}`}>
                Batal
              </button>
              <button 
                onClick={confirmationDialog.onConfirm}
                className="flex-1 py-2 text-xs font-semibold bg-red-500 hover:bg-red-600 text-white rounded-xl shadow-md transition-colors">
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

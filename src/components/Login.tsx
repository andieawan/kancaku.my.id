import React, { useState, useEffect } from "react";
import { supabase } from "../supabase";
import { MessageSquare, Lock, User, Loader2, AlertCircle } from "lucide-react";

interface LoginProps {
  onAuthSuccess: () => void;
}

export default function Login({ onAuthSuccess }: LoginProps) {
  const [isRegister, setIsRegister] = useState<boolean>(false);
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [isAdminRegister, setIsAdminRegister] = useState<boolean>(false);
  const [adminSecretCode, setAdminSecretCode] = useState<string>("");
  const [rootAdminExists, setRootAdminExists] = useState<boolean>(true); // default true to hide until verified

  // Check if root admin @cs_0 exists on mount
  useEffect(() => {
    const checkRootAdmin = async () => {
      try {
        const { data, error } = await supabase
          .from("users")
          .select("id")
          .eq("username", "cs_0")
          .maybeSingle();
        if (!error) {
          setRootAdminExists(!!data);
        }
      } catch (err) {
        console.warn("Error checking root admin cs_0:", err);
      }
    };
    checkRootAdmin();
  }, [isRegister]);

  // Simple validation
  const validateForm = (): boolean => {
    const normalizedUsername = username.trim().toLowerCase();
    if (!username || username.trim().length < 3) {
      setError("Username harus minimal 3 karakter");
      return false;
    }
    // Check if alphanumeric only for security and cleanliness
    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      setError("Username hanya boleh huruf, angka, dan underscore (_)");
      return false;
    }
    if (!password || password.length < 6) {
      setError("Password harus minimal 6 karakter");
      return false;
    }
    if (isRegister && isAdminRegister) {
      if (normalizedUsername !== "cs_0") {
        setError("Akun utama admin harus menggunakan username 'cs_0'!");
        return false;
      }
      if (adminSecretCode.trim() !== "admin123") {
        setError("Kode Rahasia Admin salah (Gunakan: admin123)");
        return false;
      }
    }
    setError("");
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setLoading(true);
    setError("");

    const normalizedUsername = username.trim().toLowerCase();
    const mockEmail = `${normalizedUsername}@koncoku.my.id`;

    try {
      if (isRegister) {
        // 1. Check if username is already taken in 'users' table
        const { data: existingUser, error: checkError } = await supabase
          .from("users")
          .select("username")
          .eq("username", normalizedUsername)
          .maybeSingle();

        if (checkError) throw checkError;

        if (existingUser) {
          setError("Username ini sudah digunakan, silakan pilih yang lain");
          setLoading(false);
          return;
        }

        // 2. Sign up user in Supabase Auth
        let user = null;
        const { data: authData, error: signUpError } = await supabase.auth.signUp({
          email: mockEmail,
          password: password,
        });

        if (signUpError) {
          if (signUpError.message.includes("User already registered") || signUpError.status === 400) {
            // The database might have been reset but auth.users still has the user.
            // Let's try to sign in with the password to verify they own the account.
            const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
              email: mockEmail,
              password: password,
            });
            
            if (signInError) {
               throw new Error("Username ini sudah terdaftar sebelumnya. Silakan login (bukan daftar) jika ini akun Anda, atau gunakan username lain jika Anda pendaftar baru.");
            }
            user = signInData.user;
          } else {
            throw signUpError;
          }
        } else {
          user = authData.user;
        }

        if (!user) {
          throw new Error("Pendaftaran gagal. Pengguna tidak terbuat.");
        }

        // 3. Save profile in public 'users' table (using upsert to support auto-creation triggers safely)
        let insertError;
        const isRootAdminReg = normalizedUsername === "cs_0";
        if ((isAdminRegister && adminSecretCode.trim() === "admin123") || isRootAdminReg) {
          // Attempt insert with 'role' column
          const { error } = await supabase.from("users").upsert({
            id: user.id,
            username: normalizedUsername,
            role: "admin",
            created_at: new Date().toISOString()
          }, { onConflict: "id" });
          
          if (error) {
            console.warn("Insert with 'role' column failed, trying self-healing fallback:", error);
            // Fallback: insert without role, use localStorage instead
            const { error: fallbackError } = await supabase.from("users").upsert({
              id: user.id,
              username: normalizedUsername,
              created_at: new Date().toISOString()
            }, { onConflict: "id" });
            
            if (fallbackError) {
              insertError = fallbackError;
            } else {
              localStorage.setItem(`admin_override_${user.id}`, "true");
            }
          } else {
            localStorage.setItem(`admin_override_${user.id}`, "true");
          }
        } else {
          const { error } = await supabase.from("users").upsert({
            id: user.id,
            username: normalizedUsername,
            created_at: new Date().toISOString()
          }, { onConflict: "id" });
          insertError = error;
        }

        if (insertError) {
          throw insertError;
        }

      } else {
        // Sign in using standard email & password
        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
          email: mockEmail,
          password: password,
        });

        if (signInError) throw signInError;
        
        // Check if user profile exists
        if (signInData.user) {
          const { data: profile } = await supabase.from("users").select("id").eq("id", signInData.user.id).maybeSingle();
          if (!profile) {
            await supabase.auth.signOut();
            throw new Error("Akun tidak ditemukan di database (mungkin database baru di-reset). Silakan daftar ulang.");
          }
        }
      }

      onAuthSuccess();
    } catch (err: any) {
      console.warn("Auth details:", err);
      const errMsg = err.message || "";
      
      if (errMsg.includes("relation") && errMsg.includes("does not exist")) {
        setError("Tabel database 'users' belum siap. Silakan salin script SQL Schema Setup di dashboard Supabase Anda terlebih dahulu!");
      } else if (errMsg.includes("row-level security") || err.code === "42501") {
        setError("Akses database diblokir oleh Row Level Security (RLS). Pastikan Anda telah menonaktifkan RLS dengan menjalankan script SQL.");
      } else if (
        err.status === 400 || 
        errMsg.includes("Invalid login credentials") || 
        errMsg.includes("invalid")
      ) {
        setError("Username atau Password salah");
      } else if (errMsg.includes("already registered") || errMsg.includes("already exists")) {
        setError("Username sudah terdaftar");
      } else {
        setError(err.message || "Terjadi kesalahan sistem");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex items-start sm:items-center justify-center bg-kc-bg p-4 relative overflow-y-auto py-8">
      {/* Background subtle visual glow */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-kc-avatar/5 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-kc-message-out/5 rounded-full blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-md bg-kc-sidebar border border-kc-border/60 p-8 rounded-2xl shadow-2xl relative z-10">
        {/* Header Icon */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 bg-kc-avatar/10 rounded-2xl flex items-center justify-center mb-4 border border-kc-avatar/20 text-kc-avatar">
            <MessageSquare size={32} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#f5f5f5]">Koncoku</h1>
          <p className="text-kc-muted text-sm mt-1">
            {isRegister ? "Buat akun baru untuk memulai" : "Masuk ke akun real-time chat Anda"}
          </p>
        </div>

        {/* Tab Toggle */}
        <div className="flex bg-kc-bg p-1 rounded-xl mb-6 border border-kc-border">
          <button
            type="button"
            className={`flex-1 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${
              !isRegister
                ? "bg-kc-active text-white shadow"
                : "text-kc-muted hover:text-[#f5f5f5]"
            }`}
            onClick={() => {
              setIsRegister(false);
              setError("");
            }}
          >
            Masuk (Login)
          </button>
          <button
            type="button"
            className={`flex-1 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${
              isRegister
                ? "bg-kc-active text-white shadow"
                : "text-kc-muted hover:text-[#f5f5f5]"
            }`}
            onClick={() => {
              setIsRegister(true);
              setError("");
            }}
          >
            Daftar (Register)
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-sm rounded-lg flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-kc-muted mb-1.5">
              Username
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-kc-muted">
                <User size={18} />
              </span>
              <input
                type="text"
                placeholder="cth: andi_dev"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={loading}
                className="w-full pl-10 pr-4 py-2.5 bg-[#242f3d] border border-kc-border rounded-xl text-white placeholder-kc-muted focus:outline-none focus:ring-1 focus:ring-kc-avatar focus:border-transparent transition-all text-sm"
                required
              />
            </div>
            {isRegister && (
              <p className="text-kc-muted text-[11px] mt-1">
                Hanya huruf, angka, dan underscore (_). Minimal 3 karakter.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-kc-muted mb-1.5">
              Password
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-kc-muted">
                <Lock size={18} />
              </span>
              <input
                type="password"
                placeholder="••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
                className="w-full pl-10 pr-4 py-2.5 bg-[#242f3d] border border-kc-border rounded-xl text-white placeholder-kc-muted focus:outline-none focus:ring-1 focus:ring-kc-avatar focus:border-transparent transition-all text-sm"
                required
              />
            </div>
          </div>

          {isRegister && !rootAdminExists && (
            <div className="space-y-3 pt-3 border-t border-kc-border/40 animate-fade-in">
              <div className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  id="admin-checkbox"
                  checked={isAdminRegister}
                  onChange={(e) => setIsAdminRegister(e.target.checked)}
                  className="w-4 h-4 rounded text-[#5288c1] bg-[#242f3d] border-kc-border focus:ring-[#5288c1] cursor-pointer"
                />
                <label htmlFor="admin-checkbox" className="text-xs text-slate-300 font-medium cursor-pointer select-none">
                  Daftar sebagai Akun Admin 🛠️
                </label>
              </div>

              {isAdminRegister && (
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#5288c1]">
                    Kode Verifikasi Admin
                  </label>
                  <input
                    type="password"
                    placeholder="Masukkan kode rahasia admin..."
                    value={adminSecretCode}
                    onChange={(e) => setAdminSecretCode(e.target.value)}
                    className="w-full px-3 py-2 bg-[#1c2430] border border-[#2e3b4d] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-[#5288c1] text-xs"
                    required={isAdminRegister}
                  />
                  <p className="text-[10px] text-amber-400">
                    💡 Kode demo tester: <strong className="font-mono">admin123</strong>
                  </p>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-[#5288c1] hover:bg-[#6499d2] disabled:bg-kc-muted/50 text-white font-medium rounded-xl transition-all shadow-lg shadow-kc-avatar/20 flex items-center justify-center gap-2 cursor-pointer mt-6"
          >
            {loading ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              <span>{isRegister ? "Daftar Sekarang" : "Masuk ke Koncoku"}</span>
            )}
          </button>
        </form>

        {/* Info */}
        <p className="text-center text-xs text-kc-muted mt-6 leading-relaxed">
          PWA didesain dengan Supabase backend dan real-time subscriptions aktif. Anda dapat mengobrol secara langsung dan instan.
        </p>
      </div>
    </div>
  );
}


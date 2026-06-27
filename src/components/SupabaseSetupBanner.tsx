import React, { useState } from "react";
import { Database, Copy, Check, ExternalLink, MessageSquare, Key } from "lucide-react";

export default function SupabaseSetupBanner() {
  const [copied, setCopied] = useState(false);

  const sqlSchema = `-- SQL SCHEMA SETUP FOR KONCOKU PWA WITH SUPABASE
-- 1. Create the Users Profile table (linked to Supabase auth.users)
create table if not exists public.users (
  id uuid references auth.users on delete cascade primary key,
  username text unique not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Create the Chats table
create table if not exists public.chats (
  chat_id text primary key,
  type text not null check (type in ('global', 'private')),
  participants text[] not null,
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

-- 5. Enable Realtime
begin;
  alter publication supabase_realtime add table public.chats;
  alter publication supabase_realtime add table public.messages;
commit;`;

  const handleCopy = () => {
    navigator.clipboard.writeText(sqlSchema);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#0e1621] text-[#f5f5f5] p-6 font-sans">
      <div className="max-w-2xl w-full bg-[#17212b] border border-[#242f3d] rounded-2xl p-8 shadow-2xl relative overflow-hidden">
        {/* Decorative background glow */}
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-teal-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-16 h-16 bg-emerald-500/10 rounded-2xl flex items-center justify-center mb-4 border border-emerald-500/20 text-emerald-400">
            <Database size={32} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            Konfigurasi Supabase Diperlukan
          </h1>
          <p className="text-slate-400 text-sm mt-2 max-w-md">
            Aplikasi <strong className="text-white">Koncoku</strong> telah berhasil dipindahkan dari Firebase ke <strong className="text-emerald-400">Supabase</strong>. Ikuti langkah mudah di bawah ini untuk menghubungkannya.
          </p>
        </div>

        <div className="space-y-6">
          {/* Step 1 */}
          <div className="flex gap-4">
            <div className="w-7 h-7 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center font-bold text-emerald-400 text-xs shrink-0 mt-0.5">
              1
            </div>
            <div>
              <h3 className="font-semibold text-white text-sm flex items-center gap-1.5">
                Buat atau Buka Proyek Supabase
                <a
                  href="https://supabase.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-400 hover:underline inline-flex items-center gap-0.5 text-xs font-normal"
                >
                  Buka Supabase <ExternalLink size={12} />
                </a>
              </h3>
              <p className="text-slate-400 text-xs mt-1">
                Daftar secara gratis di Supabase dan buat proyek baru bernama <strong>Koncoku-PWA</strong>.
              </p>
            </div>
          </div>

          {/* Step 2 */}
          <div className="flex gap-4">
            <div className="w-7 h-7 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center font-bold text-emerald-400 text-xs shrink-0 mt-0.5">
              2
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-white text-sm">
                Jalankan Skema SQL di Supabase SQL Editor
              </h3>
              <p className="text-slate-400 text-xs mt-1 mb-3">
                Masuk ke menu <strong className="text-slate-300">SQL Editor</strong> di dashboard Supabase Anda, buat query baru, lalu tempel skema berikut dan tekan tombol <strong className="text-emerald-400">Run</strong>:
              </p>
              
              {/* Code block */}
              <div className="relative rounded-xl border border-[#242f3d] bg-[#0e1621] p-4 text-xs font-mono overflow-x-auto max-h-48 text-emerald-300">
                <button
                  onClick={handleCopy}
                  className="absolute top-3 right-3 p-1.5 bg-[#17212b] hover:bg-[#202b36] text-slate-300 hover:text-white rounded border border-[#242f3d] transition-all flex items-center gap-1"
                >
                  {copied ? (
                    <>
                      <Check size={12} className="text-emerald-400" />
                      <span>Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} />
                      <span>Salin SQL</span>
                    </>
                  )}
                </button>
                <pre>{sqlSchema}</pre>
              </div>
            </div>
          </div>

          {/* Step 3 */}
          <div className="flex gap-4">
            <div className="w-7 h-7 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center font-bold text-emerald-400 text-xs shrink-0 mt-0.5">
              3
            </div>
            <div>
              <h3 className="font-semibold text-white text-sm flex items-center gap-1.5">
                Konfigurasikan API Credentials
              </h3>
              <p className="text-slate-400 text-xs mt-1">
                Salin kredensial API Supabase Anda (bisa ditemukan di <strong>Project Settings {"->"} API</strong>) dan masukkan nilai-nilainya ke dalam variabel lingkungan (Environment Variables):
              </p>
              <ul className="list-disc pl-5 text-slate-300 text-xs mt-2 space-y-1 font-mono">
                <li>VITE_SUPABASE_URL = <span className="text-slate-400">URL proyek Anda</span></li>
                <li>VITE_SUPABASE_ANON_KEY = <span className="text-slate-400">Kunci Anonim Anda (anon public)</span></li>
              </ul>
              <p className="text-xs text-amber-400 mt-2 bg-amber-400/5 border border-amber-400/10 p-2.5 rounded-lg">
                <strong>Catatan:</strong> Di lingkungan Google AI Studio, silakan tambahkan kedua variabel di atas melalui panel <strong>Settings {"->"} Secrets</strong> atau deklarasikan nilai variabel tersebut di panel konfigurasi.
              </p>
            </div>
          </div>

          {/* Step 4 */}
          <div className="flex gap-4">
            <div className="w-7 h-7 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center font-bold text-emerald-400 text-xs shrink-0 mt-0.5">
              4
            </div>
            <div>
              <h3 className="font-semibold text-white text-sm">
                Matikan Konfirmasi Email (PENTING!)
              </h3>
              <p className="text-slate-400 text-xs mt-1">
                Karena aplikasi Koncoku menggunakan mock email (e.g. <code className="text-emerald-400">username@koncoku.my.id</code>), Anda harus menonaktifkan verifikasi email di Supabase:
              </p>
              <p className="text-slate-400 text-xs mt-2">
                Buka tab <strong className="text-slate-300">Authentication</strong> di bilah samping Supabase &gt; <strong className="text-slate-300">Providers</strong> &gt; Klik <strong className="text-slate-300">Email</strong> &gt; Nonaktifkan <strong className="text-amber-400">Confirm email</strong> &gt; Klik <strong className="text-emerald-400">Save</strong>.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 pt-6 border-t border-[#242f3d] flex items-center justify-between text-xs text-slate-400">
          <span>Koncoku PWA &bull; Supabase Engine</span>
          <span className="flex items-center gap-1 text-emerald-400 font-medium">
            <Key size={12} /> Menunggu Kunci API...
          </span>
        </div>
      </div>
    </div>
  );
}

-- SQL SCHEMA SETUP FOR KANCAKU PWA WITH SUPABASE
-- Paste this script into your Supabase SQL Editor (https://supabase.com -> Project -> SQL Editor)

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
  type text not null, -- 'global', 'private', or 'group'
  name text, -- For group names
  created_by text, -- For group creators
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

-- 3.5. Create the Settings table for dynamic configurations (PWA Icon, etc.)
create table if not exists public.settings (
  key text primary key,
  value text not null
);

-- 4. Enable Row Level Security (RLS) or make them public for easy testing
-- By default, for simplicity and similar behavior to the previous client-only setup, we can disable RLS or allow public access.
-- If you want strict production-ready security, you can configure RLS rules.
alter table public.users disable row level security;
alter table public.chats disable row level security;
alter table public.messages disable row level security;
alter table public.settings disable row level security;

-- 5. Enable Supabase Realtime for instant messaging updates
-- Drop tables from publication first to avoid duplicates
begin;
  -- Add tables to the realtime publication
  alter publication supabase_realtime add table public.chats;
  alter publication supabase_realtime add table public.messages;
commit;

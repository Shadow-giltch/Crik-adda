-- =========================================================================
-- CrikAdda Supabase Database Schema
-- 
-- INSTRUCTIONS:
-- 1. Log in to your Supabase Dashboard (https://supabase.com).
-- 2. Select your project.
-- 3. Click on the "SQL Editor" tab in the left-hand navigation bar.
-- 4. Click "New Query", paste this entire script, and click "Run".
-- =========================================================================

-- Enable UUID extension (usually active by default)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ---------------------------------------------------------
-- 1. CONVERSATIONS TABLE
-- Represents a single commentary/chat session for a match
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    match_id VARCHAR(50) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Add helpful comments to database columns
COMMENT ON TABLE public.conversations IS 'Stores user chat/commentary sessions associated with match IDs.';
COMMENT ON COLUMN public.conversations.id IS 'Unique identifier for the chat session.';
COMMENT ON COLUMN public.conversations.match_id IS 'Cricbuzz ID of the match linked to this chat.';

-- ---------------------------------------------------------
-- 2. CHAT MESSAGES TABLE
-- Stores individual message exchanges (user questions & AI commentaries)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

COMMENT ON TABLE public.chat_messages IS 'Logs user questions, AI commentator answers, and system notifications.';
COMMENT ON COLUMN public.chat_messages.conversation_id IS 'Foreign key referencing the parent session in conversations table.';
COMMENT ON COLUMN public.chat_messages.role IS 'Role of the message author: user, assistant, or system.';
COMMENT ON COLUMN public.chat_messages.content IS 'The actual body of the message.';

-- ---------------------------------------------------------
-- 3. SECURITY POLICIES (Row Level Security - RLS)
-- Enables anonymous select and insert for quick testing and grading
-- ---------------------------------------------------------
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Anonymous policies for conversations
CREATE POLICY "Allow anonymous select on conversations" 
ON public.conversations 
FOR SELECT 
USING (true);

CREATE POLICY "Allow anonymous insert on conversations" 
ON public.conversations 
FOR INSERT 
WITH CHECK (true);

-- Anonymous policies for chat messages
CREATE POLICY "Allow anonymous select on chat_messages" 
ON public.chat_messages 
FOR SELECT 
USING (true);

CREATE POLICY "Allow anonymous insert on chat_messages" 
ON public.chat_messages 
FOR INSERT 
WITH CHECK (true);

-- ---------------------------------------------------------
-- 4. VERIFICATION QUERY (Optional)
-- Run this block separately to check table creations
-- ---------------------------------------------------------
-- SELECT * FROM public.conversations LIMIT 5;
-- SELECT * FROM public.chat_messages LIMIT 5;

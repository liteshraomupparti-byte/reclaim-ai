import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  FileSearch,
  ImagePlus,
  MapPin,
  MessageSquarePlus,
  Mic,
  MicOff,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { AgentAvatar } from '@/components/ui/AgentAvatar';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import {
  isTTSSupported,
  isVoiceInputSupported,
  speakText,
  startVoiceInput,
  stopSpeaking,
  subscribeVoices,
} from '@/lib/tts';
import { formatRelativeTime, formatStatusLabel } from '@/lib/utils';
import type { AssistantMessage } from '@/types';

interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
}

const QUICK_ASSIST_CARDS = [
  {
    icon: Wallet,
    title: 'I lost my wallet',
    subtitle: 'Search found wallets near your last location',
    prompt: 'I lost my black leather wallet near Central Library',
  },
  {
    icon: ShieldCheck,
    title: 'Help me find my ID card',
    subtitle: 'Check protected campus ID & lanyard finds',
    prompt: 'Help me find my student ID card on a black lanyard',
  },
  {
    icon: Sparkles,
    title: 'Show possible matches',
    subtitle: 'Review AI-scored matches for your reports',
    prompt: 'Show possible matches for my active reports',
  },
  {
    icon: FileSearch,
    title: 'Track my active reports',
    subtitle: 'Check live status and pending handovers',
    prompt: 'Track my active reports',
  },
];

function renderFormattedText(text: string) {
  return text.split('\n').map((line, idx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={idx} className={idx > 0 ? 'mt-2' : ''}>
        {parts.map((part, pIdx) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={pIdx} className="font-semibold text-[#FAFAFA]">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <React.Fragment key={pIdx}>{part}</React.Fragment>
          )
        )}
      </p>
    );
  });
}

export default function AssistantPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedPreview, setAttachedPreview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // Text-to-Speech (TTS) & Voice Input state
  const ttsSupported = isTTSSupported();
  const voiceInputSupported = isVoiceInputSupported();
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>('');
  const [speechRate, setSpeechRate] = useState<number>(1.02);
  const [listening, setListening] = useState(false);
  const stopVoiceRef = useRef<(() => void) | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = subscribeVoices((list) => {
      setVoices(list);
      if (list.length > 0) {
        setSelectedVoice((prev) => prev || list[0].name);
      }
    });
    return () => {
      unsub();
      stopSpeaking();
      stopVoiceRef.current?.();
    };
  }, []);

  const handleSpeakMessage = (msgId: string, text: string) => {
    if (speakingMsgId === msgId) {
      stopSpeaking();
      setSpeakingMsgId(null);
      return;
    }
    speakText(text, {
      voiceName: selectedVoice || undefined,
      rate: speechRate,
      onStart: () => setSpeakingMsgId(msgId),
      onEnd: () => setSpeakingMsgId((cur) => (cur === msgId ? null : cur)),
      onError: (err) => toast({ title: 'Voice playback', description: err, tone: 'info' }),
    });
  };

  const toggleVoiceInput = () => {
    if (listening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      return;
    }
    stopSpeaking();
    setSpeakingMsgId(null);
    setListening(true);
    const stop = startVoiceInput({
      onTranscript: (text, isFinal) => {
        setInput(text);
        if (isFinal && text.trim()) {
          setListening(false);
          stopVoiceRef.current = null;
        }
      },
      onEnd: () => {
        setListening(false);
        stopVoiceRef.current = null;
      },
      onError: (msg) => toast({ title: 'Voice input', description: msg, tone: 'error' }),
    });
    stopVoiceRef.current = stop;
  };

  const loadConversations = async () => {
    try {
      const res = await api.get<{ conversations: ConversationSummary[] }>('/api/assistant/conversations');
      setConversations(res.conversations);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const openConversation = async (id: string) => {
    try {
      const res = await api.get<{ conversation: { id: string; messages: AssistantMessage[] } }>(
        `/api/assistant/conversations/${id}`
      );
      setActiveId(res.conversation.id);
      setMessages(res.conversation.messages);
    } catch {
      toast({ title: 'Unable to load conversation', tone: 'error' });
    }
  };

  const startNewChat = () => {
    setActiveId('');
    setMessages([]);
    setInput('');
    clearAttachment();
  };

  const deleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await api.delete(`/api/assistant/conversations/${id}`);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) startNewChat();
  };

  const handleAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachedFile(file);
    setAttachedPreview(URL.createObjectURL(file));
  };

  const clearAttachment = () => {
    setAttachedFile(null);
    if (attachedPreview) URL.revokeObjectURL(attachedPreview);
    setAttachedPreview(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const sendMessage = async (
    textOverride?: string,
    confirmAction?: { action: string; payload: Record<string, unknown> }
  ) => {
    const content = (textOverride ?? input).trim();
    if (!content && !attachedFile && !confirmAction) return;

    setSending(true);
    const currentFile = attachedFile;
    setInput('');
    clearAttachment();

    // Optimistic user bubble
    const tempId = `temp_${Date.now()}`;
    if (!confirmAction) {
      setMessages((prev) => [
        ...prev,
        {
          id: tempId,
          role: 'user',
          content: content || 'Uploaded item photo for analysis',
          imageUrl: currentFile ? URL.createObjectURL(currentFile) : null,
          createdAt: new Date().toISOString(),
        },
      ]);
    }

    try {
      const fd = new FormData();
      if (activeId) fd.append('conversationId', activeId);
      if (content) fd.append('message', content);
      if (currentFile) fd.append('image', currentFile);
      if (confirmAction) fd.append('confirmAction', JSON.stringify(confirmAction));

      const res = await api.post<{
        conversationId: string;
        userMessage: AssistantMessage;
        assistantMessage: AssistantMessage;
      }>('/api/assistant/message', fd);

      setActiveId(res.conversationId);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        res.userMessage,
        res.assistantMessage,
      ]);
      loadConversations();

      // Automatically speak AI assistant reply aloud when Auto-Speak TTS is enabled
      if (autoSpeak && ttsSupported && res.assistantMessage?.content) {
        speakText(res.assistantMessage.content, {
          voiceName: selectedVoice || undefined,
          rate: speechRate,
          onStart: () => setSpeakingMsgId(res.assistantMessage.id),
          onEnd: () => setSpeakingMsgId((cur) => (cur === res.assistantMessage.id ? null : cur)),
        });
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast({ title: 'Assistant unavailable', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSending(false);
    }
  };

  const firstName = user?.name?.split(' ')[0] || 'there';
  const isEmpty = messages.length === 0;

  return (
    <AppShell title="AI Assistant">
      <div className="flex flex-col lg:flex-row gap-5 min-h-[calc(100vh-8.5rem)]">
        {/* Compact Conversation History Column */}
        <aside className="lg:w-60 shrink-0 flex flex-col gap-3">
          <Button variant="secondary" size="md" className="w-full justify-start" onClick={startNewChat}>
            <MessageSquarePlus className="w-4 h-4 text-violet-400" />
            New conversation
          </Button>

          {conversations.length > 0 && (
            <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-2.5 space-y-1 max-h-[520px] overflow-y-auto">
              <p className="px-2.5 py-1.5 text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
                Recent threads
              </p>
              {conversations.map((c) => (
                <div
                  key={c.id}
                  onClick={() => openConversation(c.id)}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl cursor-pointer transition-colors ${
                    activeId === c.id
                      ? 'bg-white/[0.08] text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[13px] truncate">{c.title}</p>
                    <p className="text-[11px] text-[#71717A] flex items-center gap-1 mt-0.5">
                      <Clock className="w-2.5 h-2.5" />
                      {formatRelativeTime(c.updated_at)}
                    </p>
                  </div>
                  <button
                    onClick={(e) => deleteConversation(c.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#71717A] hover:text-red-400 transition-all"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Main Assistant Stage (Image 3 inspired) */}
        <div className="flex-1 rounded-3xl bg-[#0D0D11] border border-[#27272A] flex flex-col overflow-hidden relative min-h-[600px]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[520px] h-[260px] blur-[110px] opacity-25"
            style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.55), transparent 72%)' }}
          />

          {/* Compact TTS Voice Control Header */}
          {ttsSupported && (
            <div className="relative z-20 px-4 sm:px-6 py-2.5 border-b border-white/[0.06] bg-[#0B0B0F]/75 backdrop-blur flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <AgentAvatar size="sm" speaking={Boolean(speakingMsgId)} />
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoSpeak;
                    setAutoSpeak(next);
                    if (!next) {
                      stopSpeaking();
                      setSpeakingMsgId(null);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-medium border transition-all ${
                    autoSpeak
                      ? 'bg-violet-500/15 border-violet-500/35 text-violet-200'
                      : 'bg-[#151519] border-[#27272A] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {autoSpeak ? <Volume2 className="w-3.5 h-3.5 text-violet-400" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>Voice Replies: {autoSpeak ? 'On' : 'Off'}</span>
                </button>

                {speakingMsgId && (
                  <button
                    type="button"
                    onClick={() => {
                      stopSpeaking();
                      setSpeakingMsgId(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/15 border border-red-500/30 text-[11.5px] text-red-300 hover:bg-red-500/25 transition-colors"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    Stop Speaking
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {voices.length > 0 && (
                  <select
                    aria-label="Select TTS voice"
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value)}
                    className="h-7 px-2 rounded-lg bg-[#151519] border border-[#27272A] text-[11.5px] text-[#D4D4D8] max-w-[165px] truncate focus:outline-none focus:border-violet-500/50"
                  >
                    {voices.slice(0, 10).map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name.replace(/Microsoft |Google /g, '')}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Speech speed"
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="h-7 px-2 rounded-lg bg-[#151519] border border-[#27272A] text-[11.5px] font-mono text-[#D4D4D8] focus:outline-none focus:border-violet-500/50"
                >
                  <option value={0.9}>0.9x</option>
                  <option value={1.02}>1.0x</option>
                  <option value={1.15}>1.15x</option>
                  <option value={1.3}>1.3x</option>
                </select>
              </div>
            </div>
          )}

          {isEmpty ? (
            /* Centered Hero Assistant Canvas */
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 sm:px-10 py-10">
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="mb-7"
              >
                <AgentAvatar size="lg" speaking={Boolean(speakingMsgId) || listening} />
              </motion.div>

              <motion.h2
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.08 }}
                className="font-display text-2xl sm:text-[34px] font-semibold text-center text-[#FAFAFA] leading-tight"
              >
                Hey {firstName}, how can I assist you today?
              </motion.h2>
              <p className="text-[14.5px] text-[#A1A1AA] text-center mt-2 max-w-md">
                I&apos;m your personal recovery assistant. Describe what you&apos;re looking for or upload a photo.
              </p>

              {/* Spacious Prompt Composer */}
              <div className="w-full max-w-2xl mt-8">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendMessage();
                  }}
                  className="rounded-2xl bg-[#111116] border border-violet-500/30 focus-within:border-violet-400/60 shadow-[0_12px_50px_-15px_rgba(139,92,246,0.35)] transition-all p-3.5"
                >
                  {attachedPreview && (
                    <div className="mb-3 flex items-center gap-3 p-2 rounded-xl bg-[#181820] border border-white/[0.07]">
                      <img src={attachedPreview} alt="Attached" className="w-12 h-12 rounded-lg object-cover" />
                      <span className="text-[12.5px] text-[#D4D4D8] truncate flex-1">{attachedFile?.name}</span>
                      <button
                        type="button"
                        onClick={clearAttachment}
                        className="p-1 text-[#71717A] hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    placeholder="Ask anything — e.g., 'I lost my black leather wallet near Library Cafe'..."
                    className="w-full bg-transparent text-[15px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none resize-none px-1"
                  />

                  <div className="mt-2 pt-2.5 border-t border-white/[0.06] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <input ref={fileRef} type="file" accept="image/*" onChange={handleAttach} className="hidden" />
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-[12.5px] text-[#D4D4D8] transition-colors"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-violet-400" />
                        Add photo
                      </button>

                      {voiceInputSupported && (
                        <button
                          type="button"
                          onClick={toggleVoiceInput}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] transition-all ${
                            listening
                              ? 'bg-red-500/20 border border-red-500/40 text-red-200 animate-pulse'
                              : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#D4D4D8]'
                          }`}
                        >
                          {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-violet-400" />}
                          {listening ? 'Listening...' : 'Speak'}
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={sending || (!input.trim() && !attachedFile)}
                      className="w-9 h-9 rounded-full bg-violet-500 hover:bg-violet-400 disabled:opacity-40 text-white flex items-center justify-center shadow-[0_4px_16px_rgba(139,92,246,0.5)] hover:-translate-y-[1px] active:scale-95 transition-all"
                      aria-label="Send message"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </div>

              {/* AI Quick Assist Cards (Image 3 layout) */}
              <div className="w-full max-w-2xl mt-9">
                <p className="text-[12.5px] font-medium text-[#A1A1AA] mb-3">AI Quick Assist</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {QUICK_ASSIST_CARDS.map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.title}
                        onClick={() => sendMessage(card.prompt)}
                        className="group text-left rounded-2xl bg-[#111116] border border-[#27272A] hover:border-violet-500/40 hover:bg-[#15151C] hover:-translate-y-[1.5px] transition-all duration-200 p-4 flex items-start gap-3.5"
                      >
                        <div className="w-9 h-9 rounded-xl bg-[#181820] border border-white/[0.07] flex items-center justify-center text-violet-400 shrink-0 group-hover:scale-105 transition-transform">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-display text-[14.5px] font-semibold text-[#FAFAFA] group-hover:text-white">
                            {card.title}
                          </p>
                          <p className="text-[12.5px] text-[#71717A] mt-0.5 leading-snug">{card.subtitle}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Active Conversation Stream */
            <>
              <div className="relative z-10 flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start items-start'}`}
                  >
                    {msg.role === 'assistant' && (
                      <AgentAvatar size="sm" speaking={speakingMsgId === msg.id} className="mt-0.5" />
                    )}
                    <div
                      className={`max-w-[85%] sm:max-w-[76%] space-y-3 ${
                        msg.role === 'user' ? 'items-end flex flex-col' : ''
                      }`}
                    >
                      {/* Executed Agent Tools Trace */}
                      {msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.toolCalls.map((tc, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-500/10 border border-violet-500/25 text-[11.5px] text-violet-200"
                              title={tc.summary}
                            >
                              <CheckCircle2 className="w-3 h-3 text-violet-400" />
                              {tc.label}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Message Bubble */}
                      <div
                        className={`rounded-2xl px-4.5 py-3.5 text-[14.5px] leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-[#FAFAFA] text-[#09090B] font-medium'
                            : 'bg-[#15151B] border border-[#27272A] text-[#D4D4D8]'
                        }`}
                      >
                        {msg.imageUrl && (
                          <img
                            src={msg.imageUrl}
                            alt="Uploaded item"
                            className="w-44 h-44 object-cover rounded-xl mb-2.5 border border-black/15"
                          />
                        )}
                        <div>{renderFormattedText(msg.content)}</div>

                        {msg.role === 'assistant' && ttsSupported && (
                          <div className="mt-2.5 pt-2 border-t border-white/[0.06] flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => handleSpeakMessage(msg.id, msg.content)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-all ${
                                speakingMsgId === msg.id
                                  ? 'bg-violet-500/20 text-violet-200 border border-violet-500/35'
                                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.06]'
                              }`}
                            >
                              {speakingMsgId === msg.id ? (
                                <>
                                  <Square className="w-3 h-3 fill-current text-violet-300" />
                                  <span>Stop audio</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3.5 h-3.5 text-violet-400" />
                                  <span>Listen</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Inline AI Match Cards */}
                      {msg.matches && msg.matches.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                          {msg.matches.map((m) => (
                            <div
                              key={m.matchId}
                              className="rounded-2xl bg-[#121218] border border-violet-500/30 p-3.5 flex flex-col justify-between gap-3"
                            >
                              <div className="flex items-start gap-3">
                                {m.imageUrl ? (
                                  <img
                                    src={m.imageUrl}
                                    alt={m.title}
                                    className="w-14 h-14 rounded-xl object-cover border border-white/10 shrink-0"
                                  />
                                ) : (
                                  <div className="w-14 h-14 rounded-xl bg-[#1A1A22] flex items-center justify-center shrink-0">
                                    <Sparkles className="w-5 h-5 text-violet-400" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-[11.5px] text-violet-300 font-medium">
                                      {m.score}% match
                                    </span>
                                    <Badge tone="neutral" className="text-[10.5px] px-2 py-0">
                                      {m.category}
                                    </Badge>
                                  </div>
                                  <p className="font-display text-[14.5px] font-semibold text-[#FAFAFA] truncate mt-0.5">
                                    {m.title}
                                  </p>
                                  <p className="text-[12px] text-[#71717A] flex items-center gap-1 mt-0.5">
                                    <MapPin className="w-3 h-3" />
                                    {m.location}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="flex-1 h-8 text-[12px]"
                                  onClick={() => navigate(`/items/${m.foundReportId}`)}
                                >
                                  Inspect
                                </Button>
                                {!m.matchId.startsWith('preview_') && (
                                  <Button
                                    variant="accent"
                                    size="sm"
                                    className="flex-1 h-8 text-[12px]"
                                    onClick={() => navigate(`/verify/${m.matchId}`)}
                                  >
                                    Verify
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Inline Active Reports List */}
                      {msg.reports && msg.reports.length > 0 && (
                        <div className="space-y-2 w-full">
                          {msg.reports.map((r) => (
                            <button
                              key={r.id}
                              onClick={() => navigate(`/items/${r.id}`)}
                              className="w-full text-left rounded-xl bg-[#121218] border border-[#27272A] hover:border-[#3F3F46] p-3 flex items-center justify-between gap-3 transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="font-display text-[14px] font-semibold text-[#FAFAFA] truncate">
                                  {r.title}
                                </p>
                                <p className="text-[12px] text-[#71717A]">{r.location}</p>
                              </div>
                              <Badge tone="violet">{formatStatusLabel(r.status)}</Badge>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Safe Confirmation Gate before creating reports */}
                      {msg.pendingConfirmation && (
                        <div className="rounded-2xl bg-[#14131D] border border-violet-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <p className="text-[13.5px] font-medium text-[#FAFAFA]">
                              {msg.pendingConfirmation.title}
                            </p>
                            <p className="text-[12.5px] text-[#A1A1AA] mt-0.5">
                              {msg.pendingConfirmation.description}
                            </p>
                          </div>
                          <Button
                            variant="accent"
                            size="sm"
                            loading={sending}
                            onClick={() =>
                              sendMessage(undefined, {
                                action: msg.pendingConfirmation!.action,
                                payload: msg.pendingConfirmation!.payload,
                              })
                            }
                          >
                            Confirm &amp; Publish
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}

                      {/* Suggested Follow-up Actions */}
                      {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {msg.suggestedActions.map((act, i) => (
                            <button
                              key={i}
                              onClick={() =>
                                act.href ? navigate(act.href) : act.prompt && sendMessage(act.prompt)
                              }
                              className="px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[12.5px] text-[#D4D4D8] hover:text-white transition-all"
                            >
                              {act.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {sending && (
                  <div className="flex items-center gap-2.5 text-[13.5px] text-violet-300">
                    <span className="w-2 h-2 rounded-full bg-violet-400 animate-ping" />
                    <span>Searching reports and analyzing compatibility...</span>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              {/* Sticky Bottom Composer */}
              <div className="relative z-10 p-4 border-t border-white/[0.06] bg-[#0B0B0F]/90 backdrop-blur">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendMessage();
                  }}
                  className="max-w-3xl mx-auto rounded-2xl bg-[#131319] border border-[#27272A] focus-within:border-violet-500/50 p-2 flex items-center gap-2"
                >
                  <input ref={fileRef} type="file" accept="image/*" onChange={handleAttach} className="hidden" />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="p-2.5 rounded-xl text-[#A1A1AA] hover:text-violet-300 hover:bg-white/[0.06] transition-colors"
                    title="Attach item photo"
                  >
                    <ImagePlus className="w-4.5 h-4.5" />
                  </button>

                  {voiceInputSupported && (
                    <button
                      type="button"
                      onClick={toggleVoiceInput}
                      className={`p-2.5 rounded-xl transition-all ${
                        listening
                          ? 'bg-red-500/20 text-red-300 animate-pulse'
                          : 'text-[#A1A1AA] hover:text-violet-300 hover:bg-white/[0.06]'
                      }`}
                      title={listening ? 'Stop listening' : 'Speak your message'}
                    >
                      {listening ? <MicOff className="w-4.5 h-4.5" /> : <Mic className="w-4.5 h-4.5" />}
                    </button>
                  )}

                  {attachedPreview && (
                    <div className="relative shrink-0">
                      <img src={attachedPreview} alt="Attached" className="w-9 h-9 rounded-lg object-cover" />
                      <button
                        type="button"
                        onClick={clearAttachment}
                        className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-black text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Reply to RECLAIM AI..."
                    className="flex-1 bg-transparent text-[14.5px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none px-1.5"
                  />

                  <button
                    type="submit"
                    disabled={sending || (!input.trim() && !attachedFile)}
                    className="w-9 h-9 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-40 text-white flex items-center justify-center transition-all"
                    aria-label="Send"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}

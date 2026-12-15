"use client";
import React, { useState, useEffect, useRef } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { io } from 'socket.io-client';
import { Send, User, Search, MessageSquare, MoreVertical } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getHuddleServiceUrl } from '@/lib/huddle';

const getBaseHuddleUrl = () => getHuddleServiceUrl();

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
    gold:       "var(--accent-violet, #FFFFFF)",
    goldMuted:  "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder: "var(--accent-border, rgba(255,255,255,0.28))",
    up:         "#10B981",
    upBg:       "rgba(16, 185, 129,0.08)",
    warn:       "var(--text-secondary, #A1A1AA)",
    warnBg:     "rgba(196,160,58,0.08)",
    neutral:    "#6B7280",
    neutralBg:  "rgba(107,114,128,0.08)",
    text:       "var(--text-primary, #FFFFFF)",
    textMuted:  "var(--text-secondary, #A1A1AA)",
    textDim:    "var(--text-tertiary, #71717A)",
    border:     "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:    "var(--surface-1, #0C0C0E)",
    card:       "var(--card-bg, #0C0C0E)",
    mono:       "'DM Mono', monospace",
};

// ─── Section Label ────────────────────────────────────────────────────────────
function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 2, height: 10, background: T.gold, display: "inline-block", flexShrink: 0 }} />
            <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.14em", color: T.textMuted, textTransform: "uppercase" as const }}>
                {children}
            </span>
        </div>
    );
}

export default function DirectMessagePage() {
    const { user } = useAuth();
    const [conversations, setConversations] = useState<any[]>([]);
    const [selectedConv, setSelectedConv] = useState<any>(null);
    const [messages, setMessages] = useState<any[]>([]);
    const [newMessage, setNewMessage] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [loading, setLoading] = useState(true);

    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [searching, setSearching] = useState(false);

    const socketRef = useRef<any>(null);
    const scrollRef = useRef<HTMLDivElement>(null);

    const borderLine = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    useEffect(() => {
        fetchConversations();

        const token = localStorage.getItem('auth_token');
        if (token) {
            socketRef.current = io(getBaseHuddleUrl(), { auth: { token } });

            socketRef.current.on('receive-message', (message: any) => {
                setMessages(prev => [...prev, message]);
                fetchConversations(); // Refresh last message preview
            });

            socketRef.current.on('message-sent', (message: any) => {
                setMessages(prev => [...prev, message]);
                fetchConversations();
            });
        }

        return () => {
            if (socketRef.current) socketRef.current.disconnect();
        };
    }, []);

    useEffect(() => {
        if (selectedConv) {
            fetchMessages(selectedConv._id);
        }
    }, [selectedConv]);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

    useEffect(() => {
        const delayDebounceFn = setTimeout(() => {
            if (searchQuery.trim()) {
                handleSearch(searchQuery);
            } else {
                setSearchResults([]);
            }
        }, 300);

        return () => clearTimeout(delayDebounceFn);
    }, [searchQuery]);

    const fetchConversations = async () => {
        const token = localStorage.getItem('auth_token');
        try {
            const res = await fetch(`${getBaseHuddleUrl()}/messages/conversations`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setConversations(data);
            }
        } catch (e) {
            console.error("Failed to fetch conversations", e);
        } finally {
            setLoading(false);
        }
    };

    const handleSearch = async (query: string) => {
        setSearching(true);
        const token = localStorage.getItem('auth_token');
        try {
            const API_BASE = process.env.NEXT_PUBLIC_API_URL ? `${process.env.NEXT_PUBLIC_API_URL}/api/v1` : 'http://127.0.0.1:8000/server/api/v1';
            const res = await fetch(`${API_BASE}/auth/search?q=${query}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setSearchResults(data);
            }
        } catch (e) {
            console.error("Search failed", e);
        } finally {
            setSearching(false);
        }
    };

    const startConversation = async (participantId: string) => {
        const token = localStorage.getItem('auth_token');
        try {
            const res = await fetch(`${getBaseHuddleUrl()}/messages/conversations`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ participantId })
            });
            if (res.ok) {
                const conv = await res.json();
                setSelectedConv(conv);
                setSearchQuery('');
                setSearchResults([]);
                fetchConversations();
            }
        } catch (e) {
            console.error("Failed to start conversation", e);
        }
    };

    const fetchMessages = async (convId: string) => {
        const token = localStorage.getItem('auth_token');
        try {
            const res = await fetch(`${getBaseHuddleUrl()}/messages/conversations/${convId}/messages`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setMessages(data);
            }
        } catch (e) {
            console.error("Failed to fetch messages", e);
        }
    };

    const sendMessage = (e: React.FormEvent) => {
        e.preventDefault();
        if (!newMessage.trim() || !selectedConv || !socketRef.current) return;

        const currentUserId = user?.user_id || user?.id;
        let receiverId = selectedConv.participants.find((id: string) => id !== currentUserId);
        
        if (!receiverId) {
            receiverId = currentUserId || selectedConv.participants[0];
        }

        socketRef.current.emit('send-message', {
            conversationId: selectedConv._id,
            receiverId,
            text: newMessage.trim()
        });

        setNewMessage('');
    };

    return (
        <DashboardLayout>
            {/* DM Mono font — same as ProspectsPage */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{ display: 'flex', height: 'calc(100vh - 180px)', gap: 20, padding: '24px' }}>
                {/* Conversations Sidebar */}
                <div style={{ width: 320, display: 'flex', flexDirection: 'column', overflow: 'hidden', backgroundColor: T.card, border: borderLine, borderRadius: 12 }}>
                    <div style={{ padding: 20, borderBottom: borderStrong }}>
                        <div style={{ marginBottom: 12 }}>
                            <SectionLabel>Direct Messaging</SectionLabel>
                        </div>
                        <div style={{ position: 'relative' }}>
                            <Search size={13} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: T.textDim }} />
                            <input
                                type="text"
                                placeholder="Search users…"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                style={{
                                    width: '100%', padding: '9px 12px 9px 36px',
                                    background: 'transparent', border: borderLine, borderRadius: 12,
                                    color: T.text, fontSize: 11, outline: 'none',
                                    fontFamily: T.mono,
                                }}
                            />
                        </div>
                    </div>

                    <div style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
                        {/* Search Results Overlay */}
                        <AnimatePresence>
                            {searchQuery.trim() && (
                                <div
                                    style={{
                                        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                                        background: T.surface, zIndex: 10, padding: '10px 0',
                                        borderBottom: borderLine,
                                    }}
                                >
                                    {searching ? (
                                        <div style={{ padding: 20, textAlign: 'center', color: T.textDim, fontFamily: T.mono, fontSize: 10 }}>Searching…</div>
                                    ) : searchResults.length === 0 ? (
                                        <div style={{ padding: 20, textAlign: 'center', color: T.textDim, fontFamily: T.mono, fontSize: 10 }}>No users found</div>
                                    ) : (
                                        searchResults.map(u => (
                                            <div
                                                key={u.id}
                                                onClick={() => startConversation(u.id)}
                                                style={{
                                                    padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12,
                                                    transition: 'background 0.12s',
                                                    borderBottom: borderLine
                                                }}
                                                onMouseEnter={e => e.currentTarget.style.background = T.goldMuted}
                                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                            >
                                                <div style={{ 
                                                    width: 32, height: 32, 
                                                    background: 'var(--surface-2)', 
                                                    display: 'flex', alignItems: 'center', justifyContent: 'center', 
                                                    border: borderStrong, borderRadius: 12,
                                                    color: T.gold,
                                                    fontFamily: T.mono,
                                                    fontSize: 10,
                                                    fontWeight: 600,
                                                }}>
                                                    {u.name?.[0]?.toUpperCase() || 'U'}
                                                </div>
                                                <div>
                                                    <p style={{ fontSize: 12, fontWeight: 600, color: T.text, margin: 0 }}>{u.name}</p>
                                                    <p style={{ fontSize: 9, fontFamily: T.mono, color: T.textDim, textTransform: 'uppercase', margin: "2px 0 0" }}>{u.role}</p>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                        </AnimatePresence>

                        {loading ? (
                            <div style={{ padding: 20, color: T.textDim, textAlign: 'center', fontFamily: T.mono, fontSize: 10 }}>Loading chats…</div>
                        ) : conversations.length === 0 ? (
                            <div style={{ padding: 40, textAlign: 'center' }}>
                                <MessageSquare size={20} style={{ margin: '0 auto 12px', color: T.textDim }} />
                                <p style={{ fontSize: 10, fontFamily: T.mono, color: T.textDim, textTransform: "uppercase" }}>No messages yet</p>
                            </div>
                        ) : (
                            conversations.map(conv => {
                                const isSelected = selectedConv?._id === conv._id;
                                const otherName = conv.otherParticipant?.name || (() => {
                                    const currentUserId = user?.user_id || user?.id;
                                    const otherId = conv.participants.find((id: string) => id !== currentUserId) || currentUserId || conv.participants[0] || '';
                                    return otherId === currentUserId ? `${user?.name || 'You'} (Self)` : `User ${otherId.substring(0, 8)}`;
                                })();
                                return (
                                    <div
                                        key={conv._id}
                                        onClick={() => setSelectedConv(conv)}
                                        style={{
                                            padding: '14px 20px', cursor: 'pointer', transition: 'all 0.12s',
                                            background: isSelected ? T.goldMuted : 'transparent',
                                            borderLeft: `3px solid ${isSelected ? T.gold : 'transparent'}`,
                                            borderBottom: borderLine
                                        }}
                                        onMouseEnter={e => !isSelected && (e.currentTarget.style.background = 'var(--surface-2)')}
                                        onMouseLeave={e => !isSelected && (e.currentTarget.style.background = 'transparent')}
                                    >
                                        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                            <div style={{ 
                                                width: 32, height: 32, 
                                                background: 'var(--surface-2)', 
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                border: borderStrong, borderRadius: 12,
                                                color: T.gold,
                                                fontFamily: T.mono,
                                                fontSize: 10,
                                                fontWeight: 600,
                                            }}>
                                                {otherName?.[0]?.toUpperCase() || 'U'}
                                            </div>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                                                    <p style={{ fontSize: 12, fontWeight: 600, color: T.text, margin: 0 }}>
                                                        {otherName}
                                                    </p>
                                                    <span style={{ fontSize: 9, color: T.textDim, fontFamily: T.mono }}>
                                                        {conv.lastMessage ? new Date(conv.lastMessage.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                                                    </span>
                                                </div>
                                                <p style={{ fontSize: 11, color: T.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', margin: 0 }}>
                                                    {conv.lastMessage ? conv.lastMessage.text : 'Start a conversation'}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* Chat Area */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    {selectedConv ? (
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', backgroundColor: T.card, border: borderLine, borderRadius: 12 }}>
                            {/* Chat Header */}
                            <div style={{ padding: '14px 20px', borderBottom: borderStrong, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: T.surface }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                    <div style={{ 
                                        width: 32, height: 32, 
                                        background: 'var(--surface-2)', 
                                        display: 'flex', alignItems: 'center', justifyContent: 'center', 
                                        border: borderStrong, borderRadius: 12,
                                        color: T.gold,
                                        fontFamily: T.mono,
                                        fontSize: 10,
                                        fontWeight: 600,
                                    }}>
                                        {(selectedConv.otherParticipant?.name || 'U')?.[0]?.toUpperCase()}
                                    </div>
                                    <div>
                                        <p style={{ fontSize: 13, fontWeight: 700, color: T.text, margin: 0 }}>
                                            {selectedConv.otherParticipant?.name || (() => {
                                                const currentUserId = user?.user_id || user?.id;
                                                const otherId = selectedConv.participants.find((id: string) => id !== currentUserId) || currentUserId || selectedConv.participants[0] || '';
                                                return otherId === currentUserId ? `${user?.name || 'You'} (Self)` : `User ${otherId.substring(0, 8)}`;
                                            })()}
                                        </p>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                                            <div style={{ width: 4, height: 4, background: T.up }} />
                                            <span style={{ fontSize: 9, fontFamily: T.mono, color: T.up, fontWeight: 600, textTransform: "uppercase" }}>Vetted peer</span>
                                        </div>
                                    </div>
                                </div>
                                <button style={{ background: 'none', border: 'none', color: T.textMuted, cursor: 'pointer' }}>
                                    <MoreVertical size={16} />
                                </button>
                            </div>

                            {/* Messages List */}
                            <div
                                ref={scrollRef}
                                style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
                                className="custom-scrollbar"
                            >
                                {messages.map((msg, idx) => {
                                    const currentUserId = user?.user_id || user?.id;
                                    const isMe = msg.senderId === currentUserId;
                                    return (
                                        <div
                                            key={msg._id ? `${msg._id}-${idx}` : idx}
                                            style={{
                                                alignSelf: isMe ? 'flex-end' : 'flex-start',
                                                maxWidth: '75%',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                alignItems: isMe ? 'flex-end' : 'flex-start'
                                            }}
                                        >
                                            <div style={{
                                                padding: '10px 14px',
                                                background: isMe ? T.gold : T.surface,
                                                color: isMe ? "var(--accent-contrast, #FFFFFF)" : T.text,
                                                border: isMe ? `1px solid ${T.gold}` : borderStrong, borderRadius: 12,
                                                fontFamily: T.mono,
                                                fontSize: 11,
                                                lineHeight: 1.5,
                                            }}>
                                                <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{msg.text}</p>
                                            </div>
                                            <span style={{ fontSize: 8, color: T.textDim, marginTop: 4, fontFamily: T.mono }}>
                                                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Message Input */}
                            <form onSubmit={sendMessage} style={{ padding: 20, borderTop: borderStrong, background: T.surface }}>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                    <input
                                        type="text"
                                        placeholder="Type a message…"
                                        value={newMessage}
                                        onChange={e => setNewMessage(e.target.value)}
                                        style={{
                                            flex: 1, padding: '10px 14px',
                                            background: 'transparent', border: borderLine, borderRadius: 12,
                                            color: T.text, fontSize: 11, outline: 'none',
                                            fontFamily: T.mono,
                                        }}
                                        onFocus={e => e.target.style.borderColor = T.gold}
                                        onBlur={e => e.target.style.borderColor = T.border}
                                    />
                                    <button
                                        type="submit"
                                        disabled={!newMessage.trim()}
                                        style={{
                                            padding: "10px 20px", background: newMessage.trim() ? T.gold : 'transparent',
                                            color: newMessage.trim() ? "var(--accent-contrast, #FFFFFF)" : T.textDim, 
                                            border: `1px solid ${newMessage.trim() ? T.gold : T.border}`, borderRadius: 12,
                                            fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                            letterSpacing: "0.1em", textTransform: "uppercase",
                                            cursor: newMessage.trim() ? 'pointer' : 'not-allowed',
                                            opacity: newMessage.trim() ? 1 : 0.35,
                                            transition: 'all 0.15s',
                                        }}
                                        onMouseEnter={e => { if (newMessage.trim()) { (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; (e.currentTarget as HTMLButtonElement).style.color = T.gold; } }}
                                        onMouseLeave={e => { if (newMessage.trim()) { (e.currentTarget as HTMLButtonElement).style.background = T.gold; (e.currentTarget as HTMLButtonElement).style.color = "var(--accent-contrast, #FFFFFF)"; } }}
                                    >
                                        Send
                                    </button>
                                </div>
                            </form>
                        </div>
                    ) : (
                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', border: borderLine, borderRadius: 12, backgroundColor: T.card }}>
                            <div style={{ textAlign: 'center', maxWidth: 320 }}>
                                <div style={{ width: 48, height: 48, border: borderStrong, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                                    <MessageSquare size={16} style={{ color: T.textDim }} />
                                </div>
                                <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 6, color: T.text }}>Select a Conversation</h3>
                                <p style={{ fontSize: 11, color: T.textMuted, fontFamily: T.mono, lineHeight: 1.6 }}>Choose a chat from the sidebar to establish a secure message channel.</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}

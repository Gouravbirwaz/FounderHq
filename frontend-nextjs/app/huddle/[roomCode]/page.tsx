"use client";
import React, { useEffect, useRef, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Script from 'next/script';
import { io } from 'socket.io-client';
import { PhoneOff, Clock, RefreshCw } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

const HUDDLE_SERVICE_URL = process.env.NEXT_PUBLIC_HUDDLE_SERVICE_URL || 'http://localhost:5001';

export default function HuddleRoomPage() {
    const { roomCode } = useParams() as { roomCode: string };
    const router = useRouter();
    const { user } = useAuth();

    const [room, setRoom] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [jitsiApiLoaded, setJitsiApiLoaded] = useState(false);
    const [timeLeft, setTimeLeft] = useState<number | null>(null);

    // Robust Jitsi script load fallback check
    useEffect(() => {
        if (typeof window !== 'undefined') {
            if ((window as any).JitsiMeetExternalAPI) {
                setJitsiApiLoaded(true);
                return;
            }
            const interval = setInterval(() => {
                if ((window as any).JitsiMeetExternalAPI) {
                    setJitsiApiLoaded(true);
                    clearInterval(interval);
                }
            }, 250);
            const timeout = setTimeout(() => clearInterval(interval), 15000);
            return () => {
                clearInterval(interval);
                clearTimeout(timeout);
            };
        }
    }, []);

    const socketRef = useRef<any>(null);
    const jitsiContainerRef = useRef<HTMLDivElement>(null);
    const jitsiApiRef = useRef<any>(null);
    const countdownIntervalRef = useRef<any>(null);

    const startCountdown = (startedAtStr: string, durationMinutes: number) => {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);

        const startedAt = new Date(startedAtStr).getTime();
        const durationMs = durationMinutes * 60 * 1000;
        const endTime = startedAt + durationMs;

        const updateTimer = () => {
            const now = Date.now();
            const remaining = endTime - now;
            if (remaining <= 0) {
                setTimeLeft(0);
                clearInterval(countdownIntervalRef.current);
                setError('This huddle call has expired and ended.');
                setTimeout(() => {
                    handleLeave();
                }, 2000);
            } else {
                setTimeLeft(remaining);
            }
        };

        updateTimer();
        countdownIntervalRef.current = setInterval(updateTimer, 1000);
    };

    const handleLeave = () => {
        if (jitsiApiRef.current) {
            jitsiApiRef.current.dispose();
            jitsiApiRef.current = null;
        }
        if (socketRef.current) {
            socketRef.current.disconnect();
            socketRef.current = null;
        }
        if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
        }
        router.push('/huddle');
    };

    // Clean up on unmount
    useEffect(() => {
        return () => {
            if (jitsiApiRef.current) {
                jitsiApiRef.current.dispose();
            }
            if (socketRef.current) {
                socketRef.current.disconnect();
            }
            if (countdownIntervalRef.current) {
                clearInterval(countdownIntervalRef.current);
            }
        };
    }, []);

    // 1. Fetch Room Metadata and initialize connection
    useEffect(() => {
        const init = async () => {
            const token = localStorage.getItem('auth_token');
            if (!token) {
                router.push('/login');
                return;
            }

            try {
                const roomsPath = HUDDLE_SERVICE_URL.endsWith('/rooms') ? '' : '/rooms';
                const res = await fetch(`${HUDDLE_SERVICE_URL}${roomsPath}/${roomCode}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });

                if (res.ok) {
                    const roomData = await res.json();
                    if (!roomData.active) {
                        setError('This huddle has ended');
                        setLoading(false);
                        return;
                    }
                    setRoom(roomData);
                    
                    // Join Socket.io for countdown signaling
                    joinSocketRoom(roomData, token);

                    if (roomData.startedAt) {
                        startCountdown(roomData.startedAt, roomData.durationMinutes);
                    }
                } else {
                    setError('Room not found');
                }
            } catch (e) {
                setError('Failed to connect to room');
            } finally {
                setLoading(false);
            }
        };

        if (roomCode) init();
    }, [roomCode]);

    // 2. Coordinate Socket connection in background for timers
    const joinSocketRoom = (roomData: any, token: string) => {
        if (socketRef.current) return;

        socketRef.current = io(HUDDLE_SERVICE_URL, {
            auth: { token },
            reconnectionAttempts: 5
        });

        const storedUser = localStorage.getItem('auth_user');
        const userObj = storedUser ? JSON.parse(storedUser) : null;
        const nameToUse = userObj?.name || user?.name || 'Founder';

        socketRef.current.on('connect', () => {
            socketRef.current.emit('join-room', {
                roomCode: roomData.roomCode,
                userName: nameToUse
            });
        });

        socketRef.current.on('room-timer-started', (data: any) => {
            if (data && data.startedAt) {
                startCountdown(data.startedAt, data.durationMinutes);
            }
        });

        socketRef.current.on('room-timer-status', (data: any) => {
            if (data && data.startedAt) {
                startCountdown(data.startedAt, data.durationMinutes);
            }
        });

        socketRef.current.on('room-ended', () => {
            setError('This huddle call has expired and ended.');
            setTimeout(() => {
                handleLeave();
            }, 2000);
        });
    };

    // 3. Initialize Jitsi Meet IFrame when room metadata and Jitsi script are ready
    useEffect(() => {
        if (loading || !jitsiApiLoaded || !room || !jitsiContainerRef.current) return;

        const domain = 'meet.jit.si';
        const jitsiRoomName = `founderhq-huddle-${roomCode}`;

        const storedUser = localStorage.getItem('auth_user');
        const userObj = storedUser ? JSON.parse(storedUser) : null;
        const nameToUse = userObj?.name || user?.name || 'Founder';
        const emailToUse = userObj?.email || user?.email || '';

        const configOverwrite: any = {
            startWithAudioMuted: false,
            startWithVideoMuted: room.type === 'voice',
            prejoinPageEnabled: false,
            disableDeepLinking: true,
            toolbarButtons: [
                'microphone', 'camera', 'closedcaptions', 'desktop', 'embedmeeting', 'fullscreen',
                'fodeviceselection', 'hangup', 'profile', 'chat', 'recording',
                'livestreaming', 'etherpad', 'sharedvideo', 'settings', 'raisehand',
                'videoquality', 'filmstrip', 'invite', 'feedback', 'stats', 'shortcuts',
                'tileview', 'videobackgroundblur', 'download', 'help', 'mute-everyone',
                'security'
            ]
        };

        if (room.type === 'voice') {
            configOverwrite.startAudioOnly = true;
        }

        const options = {
            roomName: jitsiRoomName,
            width: '100%',
            height: '100%',
            parentNode: jitsiContainerRef.current,
            userInfo: {
                displayName: nameToUse,
                email: emailToUse
            },
            configOverwrite,
            interfaceConfigOverwrite: {
                SHOW_JITSI_WATERMARK: false,
                SHOW_BRAND_WATERMARK: false,
                SHOW_WATERMARK_FOR_GUESTS: false,
                DEFAULT_BACKGROUND: '#111214',
            }
        };

        const api = new (window as any).JitsiMeetExternalAPI(domain, options);
        jitsiApiRef.current = api;

        api.addEventListener('videoConferenceLeft', () => {
            handleLeave();
        });

        return () => {
            if (jitsiApiRef.current) {
                jitsiApiRef.current.dispose();
                jitsiApiRef.current = null;
            }
        };
    }, [jitsiApiLoaded, room, loading]);

    // Timer format helpers
    const formatTimeLeft = (ms: number) => {
        const totalSecs = Math.floor(ms / 1000);
        if (totalSecs <= 0) return 'EXPIRED';
        const mins = Math.floor(totalSecs / 60);
        const secs = totalSecs % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    return (
        <div className="w-screen h-screen bg-[#08080a] text-white flex flex-col relative overflow-hidden">
            <Script 
                src="https://meet.jit.si/external_api.js" 
                onLoad={() => setJitsiApiLoaded(true)} 
            />

            {loading ? (
                <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
                    <RefreshCw size={24} style={{ color: '#F5C563' }} className="animate-spin" />
                    <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase", color: '#F5C563', margin: 0 }}>Connecting to Huddle Session...</p>
                </div>
            ) : error ? (
                <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
                    <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, fontWeight: 600, color: "#C46A6A", margin: 0 }}>{error}</p>
                    <button 
                        onClick={handleLeave}
                        style={{
                            padding: "9px 22px", background: "transparent", border: "1px solid #F5C56335",
                            color: "#F5C563", fontFamily: "'DM Mono', monospace", fontSize: 9, fontWeight: 600,
                            letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", transition: "all 0.15s",
                            borderRadius: "0px"
                        }}
                        onMouseEnter={e => e.currentTarget.style.borderColor = '#F5C563'}
                        onMouseLeave={e => e.currentTarget.style.borderColor = '#F5C56335'}
                    >
                        Back to Huddles
                    </button>
                </div>
            ) : (
                <div className="flex-1 w-full h-full relative">
                    {/* Floating Exit Button */}
                    <button 
                        onClick={handleLeave}
                        style={{
                            position: "absolute", top: 16, left: 16, zIndex: 50,
                            backgroundColor: "rgba(0,0,0,0.8)", border: "1px solid #F5C56335",
                            color: "#C46A6A", padding: 10, cursor: "pointer", transition: "all 0.15s",
                            borderRadius: "0px", display: "flex", alignItems: "center", justifyContent: "center"
                        }}
                        onMouseEnter={e => e.currentTarget.style.borderColor = '#F5C563'}
                        onMouseLeave={e => e.currentTarget.style.borderColor = '#F5C56335'}
                        title="Leave Huddle"
                    >
                        <PhoneOff size={16} />
                    </button>

                    {/* Floating Timer Badge */}
                    {timeLeft !== null ? (
                        <div style={{
                            position: "absolute", top: 16, left: "50%", transform: "translateX(-50%)", zIndex: 50,
                            backgroundColor: "rgba(0,0,0,0.8)", border: "1px solid #F5C56335",
                            padding: "8px 16px", display: "flex", alignItems: "center", gap: 8,
                            pointerEvents: "none", userSelect: "none", borderRadius: "0px"
                        }}>
                            <Clock size={12} style={{ color: '#F5C563' }} className="animate-pulse" />
                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", color: '#F5C563', textTransform: "uppercase" }}>
                                REMAINING: {formatTimeLeft(timeLeft)}
                            </span>
                        </div>
                    ) : room?.durationMinutes ? (
                        <div style={{
                            position: "absolute", top: 16, left: "50%", transform: "translateX(-50%)", zIndex: 50,
                            backgroundColor: "rgba(0,0,0,0.8)", border: "1px solid #F5C56335",
                            padding: "8px 16px", display: "flex", alignItems: "center", gap: 8,
                            pointerEvents: "none", userSelect: "none", borderRadius: "0px"
                        }}>
                            <Clock size={12} style={{ color: '#F5C563' }} className="animate-pulse" />
                            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", color: 'rgba(255,255,255,0.7)', textTransform: "uppercase" }}>
                                Waiting for peer to join
                             </span>
                        </div>
                    ) : null}

                    {/* Jitsi IFrame Container */}
                    <div ref={jitsiContainerRef} id="jitsi-container" className="w-full h-full" />
                </div>
            )}
        </div>
    );
}

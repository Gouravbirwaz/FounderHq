"use client";
import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { PhoneOff, Users } from 'lucide-react';

const HUDDLE_SERVICE_URL = process.env.NEXT_PUBLIC_HUDDLE_SERVICE_URL || 'http://localhost:5001';

export default function HuddlePanel() {
    const [activeTab, setActiveTab] = useState<'rooms' | 'active'>('rooms');
    const [rooms, setRooms] = useState<any[]>([]);
    const [currentRoom, setCurrentRoom] = useState<any>(null);

    const socketRef = useRef<any>(null);
    const jitsiContainerRef = useRef<HTMLDivElement>(null);
    const jitsiApiRef = useRef<any>(null);

    useEffect(() => {
        fetchRooms();

        const token = localStorage.getItem('auth_token');
        if (token) {
            socketRef.current = io(HUDDLE_SERVICE_URL, {
                auth: { token },
                transports: ['websocket', 'polling']
            });

            socketRef.current.on('connect', () => {
                console.log('Connected to Huddle signaling service');
            });

            socketRef.current.on('disconnect', () => {
                console.log('Disconnected from Huddle signaling service');
            });

            // Listen for active rooms changes from other users
            socketRef.current.on('rooms-updated', () => {
                fetchRooms();
            });
        }

        return () => {
            if (socketRef.current) {
                socketRef.current.disconnect();
            }
            if (jitsiApiRef.current) {
                jitsiApiRef.current.dispose();
            }
        };
    }, []);

    const fetchRooms = async () => {
        const token = localStorage.getItem('auth_token');
        if (!token) return;

        try {
            const res = await fetch(`${HUDDLE_SERVICE_URL}/rooms/active`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setRooms(data);
            }
        } catch (e) {
            console.error("Failed to fetch rooms", e);
        }
    };

    const createRoom = async (type: 'voice' | 'video') => {
        const token = localStorage.getItem('auth_token');
        if (!token) return;

        const res = await fetch(`${HUDDLE_SERVICE_URL}/rooms/create`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ type })
        });

        if (res.ok) {
            const room = await res.json();
            joinRoom(room);
        }
    };

    const startJitsi = (roomCode: string) => {
        const scriptId = 'jitsi-external-api';
        let script = document.getElementById(scriptId) as HTMLScriptElement;
        
        const initJitsi = () => {
            if (!jitsiContainerRef.current) return;
            
            if (jitsiApiRef.current) {
                jitsiApiRef.current.dispose();
            }
            
            const domain = 'meet.jit.si';
            const user = localStorage.getItem('auth_user') ? JSON.parse(localStorage.getItem('auth_user')!) : { name: 'Founder' };
            const roomName = `founderhq-huddle-${roomCode}`;
            
            const options = {
                roomName: roomName,
                width: '100%',
                height: '100%',
                parentNode: jitsiContainerRef.current,
                userInfo: {
                    displayName: user.name
                },
                configOverwrite: {
                    startWithAudioMuted: false,
                    startWithVideoMuted: currentRoom?.type !== 'video',
                    prejoinPageEnabled: false,
                    welcomePageEnabled: false,
                },
                interfaceConfigOverwrite: {
                    TOOLBAR_BUTTONS: [
                        'microphone', 'camera', 'closedcaptions', 'desktop', 'fullscreen',
                        'fodeviceselection', 'hangup', 'profile', 'chat', 'settings', 
                        'videoquality', 'tileview', 'videobackgroundblur'
                    ]
                }
            };
            
            // @ts-ignore
            jitsiApiRef.current = new window.JitsiMeetExternalAPI(domain, options);
            
            jitsiApiRef.current.addEventListener('videoConferenceLeft', () => {
                leaveRoom();
            });
        };

        if (!script) {
            script = document.createElement('script');
            script.id = scriptId;
            script.src = 'https://meet.jit.si/external_api.js';
            script.async = true;
            script.onload = initJitsi;
            document.body.appendChild(script);
        } else {
            // @ts-ignore
            if (window.JitsiMeetExternalAPI) {
                initJitsi();
            } else {
                script.onload = initJitsi;
            }
        }
    };

    const joinRoom = (room: any) => {
        setCurrentRoom(room);
        setActiveTab('active');

        // Let the signaling server know we are in this room
        if (socketRef.current) {
            console.log('Sending join-room for:', room.roomCode || room.roomId);
            socketRef.current.emit('join-room', {
                roomCode: room.roomCode || room.roomId,
                userName: localStorage.getItem('auth_user') ? JSON.parse(localStorage.getItem('auth_user')!).name : 'Founder'
            });
        }

        // Initialize Jitsi Conference Call Room
        setTimeout(() => {
            startJitsi(room.roomCode || room.roomId);
        }, 100);
    };

    const leaveRoom = () => {
        if (socketRef.current && currentRoom) {
            socketRef.current.emit('leave-room', { roomCode: currentRoom.roomCode || currentRoom.roomId });
        }
        if (jitsiApiRef.current) {
            jitsiApiRef.current.dispose();
            jitsiApiRef.current = null;
        }
        setCurrentRoom(null);
        setActiveTab('rooms');
        fetchRooms();
    };

    return (
        <div style={{
            width: 320,
            height: '100%',
            backgroundColor: 'var(--surface-1)',
            borderLeft: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            color: 'var(--text-primary)'
        }}>
            <div style={{ padding: '20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ fontSize: '16px', fontWeight: 600 }}>Huddles</h2>
                <Users size={18} color="var(--text-tertiary)" />
            </div>

            <div style={{ flex: 1, overflowY: 'hidden', padding: '16px', display: 'flex', flexDirection: 'column' }}>
                {activeTab === 'rooms' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', flex: 1 }}>
                        <button
                            onClick={() => createRoom('voice')}
                            style={{
                                width: '100%', padding: '12px', borderRadius: '12px',
                                background: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
                                color: '#fff', fontWeight: 600, border: 'none', cursor: 'pointer'
                            }}
                        >
                            Start Voice Huddle
                        </button>
                        <button
                            onClick={() => createRoom('video')}
                            style={{
                                width: '100%', padding: '12px', borderRadius: '12px',
                                background: 'rgba(34, 211, 238, 0.1)',
                                color: '#22d3ee', fontWeight: 600, border: '1px solid #22d3ee40', cursor: 'pointer'
                            }}
                        >
                            Start Video Huddle
                        </button>

                        <div style={{ marginTop: '20px', flex: 1, overflowY: 'auto' }}>
                            <p style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)', fontWeight: 600, letterSpacing: '0.05em', marginBottom: '12px' }}>Active Rooms</p>
                            {rooms.length === 0 ? (
                                <p style={{ fontSize: '13px', color: 'var(--text-tertiary)', textAlign: 'center', marginTop: '20px' }}>No active huddles</p>
                            ) : (
                                rooms.map(room => (
                                    <div key={room.roomId} onClick={() => joinRoom(room)} style={{
                                        padding: '10px 12px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.03)',
                                        border: '1px solid var(--border-subtle)', cursor: 'pointer', marginBottom: '8px'
                                    }}>
                                        <p style={{ fontSize: '13px', fontWeight: 500 }}>{room.type.toUpperCase()} Room</p>
                                        <p style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>{room.participants.length} developers</p>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', flex: 1 }}>
                        <div ref={jitsiContainerRef} style={{ flex: 1, width: '100%', height: '100%', borderRadius: '12px', overflow: 'hidden', backgroundColor: '#000' }} />
                    </div>
                )}
            </div>

            {currentRoom && (
                <div style={{ padding: '16px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'center', gap: '16px', backgroundColor: 'rgba(0,0,0,0.2)' }}>
                    <button onClick={leaveRoom} style={{ width: '100%', height: '40px', borderRadius: '10px', backgroundColor: '#ef4444', color: '#fff', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: 600, fontSize: '13px' }}>
                        <PhoneOff size={16} color="#fff" />
                        Leave Huddle
                    </button>
                </div>
            )}
        </div>
    );
}

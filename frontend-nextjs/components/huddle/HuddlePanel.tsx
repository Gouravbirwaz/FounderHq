"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import { PhoneOff, Users, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { createHuddleSocket, getHuddleIceServers, getHuddleServiceUrl } from "@/lib/huddle";

interface PeerView {
    socketId: string;
    userName: string;
    stream: MediaStream | null;
}

function PanelVideoTile({ stream, label, muted = false }: { stream: MediaStream | null; label: string; muted?: boolean }) {
    const ref = useRef<HTMLVideoElement | null>(null);
    useEffect(() => {
        if (ref.current) {
            ref.current.srcObject = stream;
            if (stream) ref.current.play().catch(() => {});
        }
    }, [stream]);

    return (
        <div style={{ position: "relative", borderRadius: "12px", overflow: "hidden", background: "#121216", border: "1px solid #1E1E22", minHeight: 120, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {stream ? (
                <video ref={ref} autoPlay playsInline muted={muted} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
                <span style={{ fontSize: 11, color: "#71717A" }}>{label}</span>
            )}
            <span style={{ position: "absolute", left: 8, bottom: 8, padding: "2px 8px", borderRadius: "8px", background: "rgba(0,0,0,0.75)", fontSize: 10, color: "#FFFFFF" }}>
                {label}
            </span>
        </div>
    );
}

export default function HuddlePanel() {
    const [activeTab, setActiveTab] = useState<"rooms" | "active">("rooms");
    const [rooms, setRooms] = useState<any[]>([]);
    const [currentRoom, setCurrentRoom] = useState<any>(null);
    const [localStream, setLocalStream] = useState<MediaStream | null>(null);
    const [remotePeers, setRemotePeers] = useState<PeerView[]>([]);
    const [isMicOn, setIsMicOn] = useState(true);
    const [isCamOn, setIsCamOn] = useState(true);

    const socketRef = useRef<Socket | null>(null);
    const localStreamRef = useRef<MediaStream | null>(null);
    const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
    const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());

    const fetchRooms = useCallback(async () => {
        const token = localStorage.getItem("auth_token");
        if (!token) return;
        try {
            const res = await fetch(`${getHuddleServiceUrl()}/rooms/active`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "ngrok-skip-browser-warning": "true",
                },
            });
            if (res.ok) {
                const data = await res.json();
                setRooms(data);
            }
        } catch (e) {
            console.error("Failed to fetch rooms", e);
        }
    }, []);

    const createPeer = useCallback((remoteSocketId: string, userName: string) => {
        const existing = peersRef.current.get(remoteSocketId);
        if (existing) return existing;
        const pc = new RTCPeerConnection(getHuddleIceServers());
        peersRef.current.set(remoteSocketId, pc);

        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current!));
        }

        pc.onicecandidate = (e) => {
            if (e.candidate && socketRef.current) {
                socketRef.current.emit("ice-candidate", { to: remoteSocketId, candidate: e.candidate });
            }
        };

        pc.ontrack = (e) => {
            const stream = e.streams?.[0] || new MediaStream([e.track]);
            setRemotePeers((prev) => {
                const idx = prev.findIndex((p) => p.socketId === remoteSocketId);
                if (idx >= 0) {
                    const next = [...prev];
                    next[idx] = { ...next[idx], stream };
                    return next;
                }
                return [...prev, { socketId: remoteSocketId, userName, stream }];
            });
        };

        return pc;
    }, []);

    const stopMediaAndPeers = useCallback(() => {
        peersRef.current.forEach((pc) => { try { pc.close(); } catch {} });
        peersRef.current.clear();
        pendingIceRef.current.clear();
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((t) => { try { t.stop(); } catch {} });
            localStreamRef.current = null;
        }
        setLocalStream(null);
        setRemotePeers([]);
    }, []);

    useEffect(() => {
        fetchRooms();
        const token = localStorage.getItem("auth_token");
        if (!token) return;

        const socket = createHuddleSocket(token);
        socketRef.current = socket;

        socket.on("rooms-updated", () => fetchRooms());

        socket.on("room-joined", async (data: { participants?: Array<{ socketId: string; userName?: string }> }) => {
            for (const p of data?.participants || []) {
                const pc = createPeer(p.socketId, p.userName || "Peer");
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                socket.emit("offer", { to: p.socketId, offer });
            }
        });

        socket.on("user-joined", ({ socketId, userName }: { socketId: string; userName?: string }) => {
            if (socketId) createPeer(socketId, userName || "Peer");
        });

        socket.on("offer", async ({ from, offer }: { from: string; offer: RTCSessionDescriptionInit }) => {
            const pc = createPeer(from, "Peer");
            await pc.setRemoteDescription(new RTCSessionDescription(offer));
            const queued = pendingIceRef.current.get(from) || [];
            for (const c of queued) await pc.addIceCandidate(new RTCIceCandidate(c));
            pendingIceRef.current.delete(from);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit("answer", { to: from, answer });
        });

        socket.on("answer", async ({ from, answer }: { from: string; answer: RTCSessionDescriptionInit }) => {
            const pc = peersRef.current.get(from);
            if (!pc) return;
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
            const queued = pendingIceRef.current.get(from) || [];
            for (const c of queued) await pc.addIceCandidate(new RTCIceCandidate(c));
            pendingIceRef.current.delete(from);
        });

        socket.on("ice-candidate", async ({ from, candidate }: { from: string; candidate: RTCIceCandidateInit }) => {
            const pc = peersRef.current.get(from);
            if (!pc || !candidate) return;
            if (pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            } else {
                const q = pendingIceRef.current.get(from) || [];
                q.push(candidate);
                pendingIceRef.current.set(from, q);
            }
        });

        socket.on("user-left", ({ socketId }: { socketId: string }) => {
            const pc = peersRef.current.get(socketId);
            if (pc) { try { pc.close(); } catch {} peersRef.current.delete(socketId); }
            setRemotePeers((prev) => prev.filter((p) => p.socketId !== socketId));
        });

        return () => {
            stopMediaAndPeers();
            socket.disconnect();
        };
    }, [createPeer, fetchRooms, stopMediaAndPeers]);

    const joinRoom = async (room: any) => {
        setCurrentRoom(room);
        setActiveTab("active");
        const isVideo = room?.type === "video";
        setIsCamOn(isVideo);

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: isVideo });
            localStreamRef.current = stream;
            setLocalStream(stream);
        } catch {}

        const userName = localStorage.getItem("auth_user") ? JSON.parse(localStorage.getItem("auth_user")!).name : "Founder";
        socketRef.current?.emit("join-room", {
            roomCode: room.roomCode || room.roomId,
            userName,
        });
    };

    const createRoom = async (type: "voice" | "video") => {
        const token = localStorage.getItem("auth_token");
        if (!token) return;
        const res = await fetch(`${getHuddleServiceUrl()}/rooms/create`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                "ngrok-skip-browser-warning": "true",
            },
            body: JSON.stringify({ type }),
        });
        if (res.ok) {
            const room = await res.json();
            await joinRoom(room);
        }
    };

    const leaveRoom = () => {
        if (socketRef.current && currentRoom) {
            socketRef.current.emit("leave-room", { roomCode: currentRoom.roomCode || currentRoom.roomId });
        }
        stopMediaAndPeers();
        setCurrentRoom(null);
        setActiveTab("rooms");
        fetchRooms();
    };

    const toggleMic = () => {
        const next = !isMicOn;
        localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
        setIsMicOn(next);
    };

    const toggleCam = () => {
        const next = !isCamOn;
        localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = next; });
        setIsCamOn(next);
    };

    return (
        <div
            style={{
                width: 320,
                height: "100%",
                backgroundColor: "var(--card-bg, #0C0C0E)",
                borderLeft: "1px solid var(--border-default, #1E1E22)",
                display: "flex",
                flexDirection: "column",
                color: "var(--text-primary, #FFFFFF)",
            }}
        >
            <div style={{ padding: "18px 20px", borderBottom: "1px solid var(--border-default, #1E1E22)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ fontSize: "15px", fontWeight: 700, margin: 0 }}>Huddles</h2>
                <Users size={17} color="var(--text-tertiary, #71717A)" />
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: "16px", display: "flex", flexDirection: "column" }}>
                {activeTab === "rooms" ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px", flex: 1 }}>
                        <button
                            onClick={() => createRoom("voice")}
                            style={{
                                width: "100%",
                                padding: "11px",
                                borderRadius: "9999px",
                                background: "var(--accent-cta, #D5EC5C)",
                                color: "var(--accent-contrast, #0C0D0E)",
                                fontWeight: 700,
                                fontSize: "13px",
                                border: "none",
                                cursor: "pointer",
                            }}
                        >
                            Start Voice Huddle
                        </button>
                        <button
                            onClick={() => createRoom("video")}
                            style={{
                                width: "100%",
                                padding: "11px",
                                borderRadius: "12px",
                                background: "var(--surface-2, #121216)",
                                color: "var(--text-primary, #FFFFFF)",
                                fontWeight: 600,
                                fontSize: "13px",
                                border: "1px solid var(--border-default, #1E1E22)",
                                cursor: "pointer",
                            }}
                        >
                            Start Video Huddle
                        </button>

                        <div style={{ marginTop: "12px", flex: 1, overflowY: "auto" }}>
                            <p style={{ fontSize: "10px", textTransform: "uppercase", color: "var(--text-tertiary, #71717A)", fontWeight: 700, letterSpacing: "0.08em", marginBottom: "10px" }}>
                                Active Rooms
                            </p>
                            {rooms.length === 0 ? (
                                <p style={{ fontSize: "12px", color: "var(--text-tertiary, #71717A)", textAlign: "center", marginTop: "20px" }}>
                                    No active huddles
                                </p>
                            ) : (
                                rooms.map((room) => (
                                    <div
                                        key={room.roomCode || room.roomId || room._id}
                                        onClick={() => joinRoom(room)}
                                        style={{
                                            padding: "10px 12px",
                                            borderRadius: "12px",
                                            backgroundColor: "var(--surface-2, #121216)",
                                            border: "1px solid var(--border-default, #1E1E22)",
                                            cursor: "pointer",
                                            marginBottom: "8px",
                                        }}
                                    >
                                        <p style={{ fontSize: "13px", fontWeight: 600, margin: 0 }}>{room.type.toUpperCase()} Room</p>
                                        <p style={{ fontSize: "11px", color: "var(--text-tertiary, #71717A)", margin: "2px 0 0" }}>
                                            {room.participants.length} participants
                                        </p>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        <PanelVideoTile stream={localStream} label="You" muted={true} />
                        {remotePeers.map((p) => (
                            <PanelVideoTile key={p.socketId} stream={p.stream} label={p.userName} />
                        ))}
                    </div>
                )}
            </div>

            {currentRoom && (
                <div style={{ padding: "14px", borderTop: "1px solid var(--border-default)", display: "flex", gap: "8px", backgroundColor: "var(--surface-1)" }}>
                    <button
                        onClick={toggleMic}
                        style={{ flex: 1, height: "38px", borderRadius: "10px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: isMicOn ? "var(--text-primary)" : "#EF4444", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                    >
                        {isMicOn ? <Mic size={15} /> : <MicOff size={15} />}
                    </button>
                    {currentRoom.type === "video" && (
                        <button
                            onClick={toggleCam}
                            style={{ flex: 1, height: "38px", borderRadius: "10px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: isCamOn ? "var(--text-primary)" : "#EF4444", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                        >
                            {isCamOn ? <Video size={15} /> : <VideoOff size={15} />}
                        </button>
                    )}
                    <button
                        onClick={leaveRoom}
                        style={{ flex: 2, height: "38px", borderRadius: "10px", backgroundColor: "#EF4444", color: "#FFFFFF", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", fontWeight: 700, fontSize: "12px" }}
                    >
                        <PhoneOff size={14} />
                        Leave
                    </button>
                </div>
            )}
        </div>
    );
}

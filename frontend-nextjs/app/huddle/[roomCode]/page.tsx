"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { Socket } from "socket.io-client";
import {
    PhoneOff, Clock, RefreshCw, Mic, MicOff, Video, VideoOff,
    MonitorUp, MessageSquare, Send, Users, X, Copy, Check
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { createHuddleSocket, getHuddleIceServers, getHuddleServiceUrl } from "@/lib/huddle";

interface RemotePeer {
    socketId: string;
    userId?: string | null;
    userName: string;
    stream: MediaStream | null;
    isMicOn: boolean;
    isCamOn: boolean;
}

interface ChatMsg {
    id: string;
    senderName: string;
    text: string;
    timestamp: string;
    isSelf?: boolean;
}

function MediaTile({
    stream,
    label,
    muted = false,
    isMicOn = true,
    isCamOn = true,
    isVoiceOnly = false,
}: {
    stream: MediaStream | null;
    label: string;
    muted?: boolean;
    isMicOn?: boolean;
    isCamOn?: boolean;
    isVoiceOnly?: boolean;
}) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [, setTrackVersion] = useState(0);
    const hasVideoTrack = Boolean(stream && stream.getVideoTracks().some((t) => t.enabled && t.readyState === "live"));
    const showVideo = !isVoiceOnly && isCamOn && hasVideoTrack;

    useEffect(() => {
        if (!stream) return;
        const bump = () => setTrackVersion((v) => v + 1);
        stream.addEventListener("addtrack", bump);
        stream.addEventListener("removetrack", bump);
        const tracks = stream.getTracks();
        tracks.forEach((t) => {
            t.addEventListener("unmute", bump);
            t.addEventListener("ended", bump);
        });
        return () => {
            stream.removeEventListener("addtrack", bump);
            stream.removeEventListener("removetrack", bump);
            tracks.forEach((t) => {
                t.removeEventListener("unmute", bump);
                t.removeEventListener("ended", bump);
            });
        };
    }, [stream]);

    useEffect(() => {
        const el = videoRef.current;
        if (!el) return;
        if (stream) {
            if (el.srcObject !== stream) {
                el.srcObject = stream;
            }
            el.play().catch(() => {});
        } else {
            el.srcObject = null;
        }
    }, [stream, showVideo]);

    const initials = (label || "F")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || "")
        .join("");

    return (
        <div
            style={{
                position: "relative",
                background: "#0C0C0E",
                border: "1px solid #1E1E22",
                borderRadius: "16px",
                overflow: "hidden",
                minHeight: 240,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
            }}
        >
            {stream && (
                <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted={muted}
                    style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        display: showVideo ? "block" : "none",
                        transform: muted ? "scaleX(-1)" : undefined,
                    }}
                />
            )}

            {!showVideo && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                    <div
                        style={{
                            width: 72,
                            height: 72,
                            borderRadius: "50%",
                            background: "rgba(255,255,255,0.08)",
                            border: "1px solid rgba(255,255,255,0.22)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 22,
                            fontWeight: 700,
                            color: "#FFFFFF",
                            fontFamily: "'JetBrains Mono', monospace",
                        }}
                    >
                        {initials || "FH"}
                    </div>
                    <span style={{ fontSize: 12, color: "#A1A1AA", fontFamily: "'JetBrains Mono', monospace" }}>
                        {isVoiceOnly ? "VOICE CONNECTED" : "CAMERA OFF"}
                    </span>
                </div>
            )}

            <div
                style={{
                    position: "absolute",
                    left: 12,
                    bottom: 12,
                    right: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    pointerEvents: "none",
                }}
            >
                <span
                    style={{
                        padding: "5px 10px",
                        borderRadius: "10px",
                        background: "rgba(0,0,0,0.75)",
                        border: "1px solid #1E1E22",
                        fontSize: 12,
                        fontWeight: 600,
                        color: "#FFFFFF",
                    }}
                >
                    {label}
                </span>
                <span
                    style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background: isMicOn ? "rgba(16,185,129,0.16)" : "rgba(239,68,68,0.18)",
                        border: `1px solid ${isMicOn ? "rgba(16,185,129,0.4)" : "rgba(239,68,68,0.4)"}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: isMicOn ? "#10B981" : "#EF4444",
                    }}
                >
                    {isMicOn ? <Mic size={13} /> : <MicOff size={13} />}
                </span>
            </div>
        </div>
    );
}

export default function HuddleRoomPage() {
    const { roomCode } = useParams() as { roomCode: string };
    const router = useRouter();
    const { user } = useAuth();

    const [room, setRoom] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [timeLeft, setTimeLeft] = useState<number | null>(null);

    const [localStream, setLocalStream] = useState<MediaStream | null>(null);
    const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([]);
    const [isMicOn, setIsMicOn] = useState(true);
    const [isCamOn, setIsCamOn] = useState(true);
    const [isSharingScreen, setIsSharingScreen] = useState(false);
    const [mediaWarning, setMediaWarning] = useState<string | null>(null);
    const [socketConnected, setSocketConnected] = useState(false);

    const [chatOpen, setChatOpen] = useState(false);
    const [chatMessages, setChatMessages] = useState<ChatMsg[]>([]);
    const [chatInput, setChatInput] = useState("");
    const [copiedCode, setCopiedCode] = useState(false);

    const socketRef = useRef<Socket | null>(null);
    const localStreamRef = useRef<MediaStream | null>(null);
    const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
    const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
    const lastIceRestartRef = useRef<Map<string, number>>(new Map());
    const countdownIntervalRef = useRef<any>(null);
    const userNameRef = useRef<string>("Founder");
    const handleLeaveRef = useRef<() => void>(() => {});

    useEffect(() => {
        if (user?.name) {
            userNameRef.current = user.name;
        }
    }, [user?.name]);

    const startCountdown = useCallback((startedAtStr: string, durationMinutes: number) => {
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
                setError("This huddle call has expired and ended.");
                setTimeout(() => {
                    router.push("/huddle");
                }, 2000);
            } else {
                setTimeLeft(remaining);
            }
        };

        updateTimer();
        countdownIntervalRef.current = setInterval(updateTimer, 1000);
    }, [router]);

    const cleanupCall = useCallback(() => {
        if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
        }
        peersRef.current.forEach((pc) => {
            try { pc.close(); } catch {}
        });
        peersRef.current.clear();
        pendingIceRef.current.clear();
        setRemotePeers([]);

        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((t) => {
                try { t.stop(); } catch {}
            });
            localStreamRef.current = null;
        }
        setLocalStream(null);

        if (socketRef.current) {
            try {
                socketRef.current.emit("leave-room", { roomCode: (roomCode || "").toUpperCase() });
                socketRef.current.disconnect();
            } catch {}
            socketRef.current = null;
        }
        setSocketConnected(false);
    }, [roomCode]);

    const handleLeave = useCallback(() => {
        cleanupCall();
        router.push("/huddle");
    }, [cleanupCall, router]);

    useEffect(() => {
        handleLeaveRef.current = handleLeave;
    }, [handleLeave]);

    const createPeerConnection = useCallback((remoteSocketId: string, remoteName: string, remoteUserId?: string | null) => {
        const existing = peersRef.current.get(remoteSocketId);
        if (existing) {
            if (remoteName && remoteName !== "Peer") {
                setRemotePeers((prev) =>
                    prev.map((p) =>
                        p.socketId === remoteSocketId && p.userName === "Peer"
                            ? { ...p, userName: remoteName, userId: remoteUserId ?? p.userId }
                            : p
                    )
                );
            }
            return existing;
        }

        const pc = new RTCPeerConnection(getHuddleIceServers());
        peersRef.current.set(remoteSocketId, pc);

        // Attach local tracks (or recvonly transceivers so remote media still negotiates when listen-only)
        let hasAudio = false;
        let hasVideo = false;
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
                if (track.kind === "audio") hasAudio = true;
                if (track.kind === "video") hasVideo = true;
                pc.addTrack(track, localStreamRef.current!);
            });
        }
        if (!hasAudio) {
            try { pc.addTransceiver("audio", { direction: "recvonly" }); } catch {}
        }
        if (!hasVideo) {
            try { pc.addTransceiver("video", { direction: "recvonly" }); } catch {}
        }

        pc.onicecandidate = (event) => {
            if (event.candidate && socketRef.current) {
                socketRef.current.emit("ice-candidate", {
                    to: remoteSocketId,
                    candidate: event.candidate,
                });
            }
        };

        pc.ontrack = (event) => {
            setRemotePeers((prev) => {
                const idx = prev.findIndex((p) => p.socketId === remoteSocketId);
                const existingTracks = idx >= 0 && prev[idx].stream ? prev[idx].stream!.getTracks() : [];
                const streamTracks = event.streams?.[0]?.getTracks() || [];
                const merged = new Map<string, MediaStreamTrack>();
                [...existingTracks, ...streamTracks, event.track].forEach((t) => merged.set(t.id, t));
                const nextStream = new MediaStream(Array.from(merged.values()));

                if (idx >= 0) {
                    const updated = [...prev];
                    updated[idx] = { ...updated[idx], stream: nextStream };
                    return updated;
                }
                return [
                    ...prev,
                    {
                        socketId: remoteSocketId,
                        userId: remoteUserId,
                        userName: remoteName,
                        stream: nextStream,
                        isMicOn: true,
                        isCamOn: true,
                    },
                ];
            });
        };

        const triggerIceRestart = async (reason: string) => {
            setMediaWarning(reason);
            const now = Date.now();
            const lastAttempt = lastIceRestartRef.current.get(remoteSocketId) || 0;
            if (now - lastAttempt < 5000) return;
            lastIceRestartRef.current.set(remoteSocketId, now);

            const socket = socketRef.current;
            if (!socket || !socket.connected || pc.signalingState !== "stable") return;
            try {
                pc.restartIce?.();
                const offer = await pc.createOffer({ iceRestart: true });
                await pc.setLocalDescription(offer);
                socket.emit("offer", { to: remoteSocketId, offer });
            } catch (err) {
                console.warn("ICE restart renegotiation failed:", err);
            }
        };

        const clearIceWarning = () => {
            setMediaWarning((prev) =>
                prev && prev.includes("ICE") ? null : prev
            );
        };

        pc.oniceconnectionstatechange = () => {
            if (pc.iceConnectionState === "failed") {
                void triggerIceRestart("Peer media connection interrupted — attempting ICE reconnect...");
            } else if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
                clearIceWarning();
            }
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === "closed") {
                setRemotePeers((prev) => prev.filter((p) => p.socketId !== remoteSocketId));
            } else if (pc.connectionState === "failed") {
                void triggerIceRestart("Peer WebRTC connection failed (network/NAT firewall). Retrying ICE...");
            } else if (pc.connectionState === "connected") {
                clearIceWarning();
            }
        };

        // Ensure remote peer tile appears immediately while media negotiates
        setRemotePeers((prev) => {
            if (prev.some((p) => p.socketId === remoteSocketId)) return prev;
            return [
                ...prev,
                {
                    socketId: remoteSocketId,
                    userId: remoteUserId,
                    userName: remoteName,
                    stream: null,
                    isMicOn: true,
                    isCamOn: true,
                },
            ];
        });

        return pc;
    }, []);

    // Initialize room metadata, local media, and direct WebRTC socket signaling (no third-party login)
    useEffect(() => {
        let cancelled = false;
        const normalizedCode = (roomCode || "").trim().toUpperCase();

        const init = async () => {
            const token = localStorage.getItem("auth_token");
            if (!token) {
                router.push("/login");
                return;
            }

            const storedUser = localStorage.getItem("auth_user");
            const userObj = storedUser ? JSON.parse(storedUser) : null;
            const nameToUse = userObj?.name || userNameRef.current || "Founder";
            userNameRef.current = nameToUse;

            try {
                const huddleBaseUrl = getHuddleServiceUrl();
                const res = await fetch(`${huddleBaseUrl}/rooms/${normalizedCode}`, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "ngrok-skip-browser-warning": "true",
                    },
                });

                if (!res.ok) {
                    const errBody = await res.json().catch(() => null);
                    setError(errBody?.message || (res.status === 401 ? "Session expired. Please log in again." : "Room not found"));
                    setLoading(false);
                    return;
                }

                const roomData = await res.json();
                if (!roomData.active) {
                    setError("This huddle has ended");
                    setLoading(false);
                    return;
                }
                if (cancelled) return;

                setRoom(roomData);
                const isVoiceOnly = roomData.type === "voice";
                setIsCamOn(!isVoiceOnly);

                if (roomData.startedAt) {
                    startCountdown(roomData.startedAt, roomData.durationMinutes);
                }

                // Acquire local media before joining WebRTC signaling
                if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
                    try {
                        const stream = await navigator.mediaDevices.getUserMedia({
                            audio: true,
                            video: !isVoiceOnly,
                        });
                        if (!cancelled) {
                            localStreamRef.current = stream;
                            setLocalStream(stream);
                        } else {
                            stream.getTracks().forEach((t) => t.stop());
                        }
                    } catch {
                        // Fallback to audio-only if camera failed
                        try {
                            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
                            if (!cancelled) {
                                localStreamRef.current = audioOnly;
                                setLocalStream(audioOnly);
                                setIsCamOn(false);
                                if (!isVoiceOnly) {
                                    setMediaWarning("Camera unavailable — joined with audio only.");
                                }
                            } else {
                                audioOnly.getTracks().forEach((t) => t.stop());
                            }
                        } catch {
                            if (!cancelled) {
                                setIsMicOn(false);
                                setIsCamOn(false);
                                setMediaWarning("Microphone/camera permission denied — joined in listen-only mode.");
                            }
                        }
                    }
                }

                if (cancelled) return;

                // Connect Socket.io signaling server
                const socket = createHuddleSocket(token);
                socketRef.current = socket;

                socket.on("connect", () => {
                    if (cancelled) return;
                    setSocketConnected(true);
                    setMediaWarning((prev) =>
                        prev && prev.includes("Signaling") ? null : prev
                    );
                    socket.emit("join-room", {
                        roomCode: roomData.roomCode || normalizedCode,
                        userName: userNameRef.current || nameToUse,
                    });
                });

                socket.on("disconnect", () => {
                    if (cancelled) return;
                    setSocketConnected(false);
                });

                socket.on("connect_error", (err: Error) => {
                    if (cancelled) return;
                    setSocketConnected(false);
                    setMediaWarning(`Signaling connection issue: ${err.message || "Retrying..."}`);
                });

                socket.on("room-joined", async (data: { participants?: Array<{ socketId: string; userId?: string; userName?: string }> }) => {
                    const peers = data?.participants || [];
                    for (const p of peers) {
                        const pc = createPeerConnection(p.socketId, p.userName || "Peer", p.userId);
                        try {
                            const offer = await pc.createOffer();
                            await pc.setLocalDescription(offer);
                            socket.emit("offer", { to: p.socketId, offer });
                        } catch (err) {
                            console.warn("Offer creation failed:", err);
                        }
                    }
                });

                socket.on("user-joined", ({ socketId, userId, userName }: { socketId: string; userId?: string; userName?: string }) => {
                    if (socketId) {
                        createPeerConnection(socketId, userName || "Peer", userId);
                    }
                });

                socket.on("offer", async ({ from, offer, userName, userId }: { from: string; offer: RTCSessionDescriptionInit; userName?: string; userId?: string }) => {
                    const pc = createPeerConnection(from, userName || "Peer", userId);
                    try {
                        await pc.setRemoteDescription(new RTCSessionDescription(offer));
                        const queued = pendingIceRef.current.get(from) || [];
                        for (const c of queued) {
                            await pc.addIceCandidate(new RTCIceCandidate(c));
                        }
                        pendingIceRef.current.delete(from);

                        const answer = await pc.createAnswer();
                        await pc.setLocalDescription(answer);
                        socket.emit("answer", { to: from, answer });
                    } catch (err) {
                        console.warn("Failed handling offer:", err);
                    }
                });

                socket.on("answer", async ({ from, answer }: { from: string; answer: RTCSessionDescriptionInit }) => {
                    const pc = peersRef.current.get(from);
                    if (!pc) return;
                    try {
                        await pc.setRemoteDescription(new RTCSessionDescription(answer));
                        const queued = pendingIceRef.current.get(from) || [];
                        for (const c of queued) {
                            await pc.addIceCandidate(new RTCIceCandidate(c));
                        }
                        pendingIceRef.current.delete(from);
                    } catch (err) {
                        console.warn("Failed handling answer:", err);
                    }
                });

                socket.on("ice-candidate", async ({ from, candidate }: { from: string; candidate: RTCIceCandidateInit }) => {
                    const pc = peersRef.current.get(from);
                    if (!pc || !candidate) return;
                    if (pc.remoteDescription) {
                        try {
                            await pc.addIceCandidate(new RTCIceCandidate(candidate));
                        } catch {}
                    } else {
                        const list = pendingIceRef.current.get(from) || [];
                        list.push(candidate);
                        pendingIceRef.current.set(from, list);
                    }
                });

                socket.on("media-state-changed", ({ socketId, isMicOn: peerMic, isCamOn: peerCam }: { socketId: string; isMicOn: boolean; isCamOn: boolean }) => {
                    setRemotePeers((prev) =>
                        prev.map((p) => (p.socketId === socketId ? { ...p, isMicOn: peerMic, isCamOn: peerCam } : p))
                    );
                });

                socket.on("user-left", ({ socketId }: { socketId: string }) => {
                    const pc = peersRef.current.get(socketId);
                    if (pc) {
                        try { pc.close(); } catch {}
                        peersRef.current.delete(socketId);
                    }
                    pendingIceRef.current.delete(socketId);
                    setRemotePeers((prev) => prev.filter((p) => p.socketId !== socketId));
                });

                socket.on("room-chat-message", (msg: { senderId?: string; senderName?: string; text: string; timestamp?: string }) => {
                    setChatMessages((prev) => [
                        ...prev,
                        {
                            id: `${Date.now()}-${Math.random()}`,
                            senderName: msg.senderName || "Participant",
                            text: msg.text,
                            timestamp: msg.timestamp || new Date().toISOString(),
                            isSelf: msg.senderName === userNameRef.current,
                        },
                    ]);
                });

                socket.on("room-timer-started", (data: any) => {
                    if (data?.startedAt) startCountdown(data.startedAt, data.durationMinutes);
                });

                socket.on("room-timer-status", (data: any) => {
                    if (data?.startedAt) startCountdown(data.startedAt, data.durationMinutes);
                });

                socket.on("room-ended", () => {
                    setError("This huddle call has expired and ended.");
                    setTimeout(() => {
                        handleLeaveRef.current();
                    }, 2000);
                });

                socket.on("room-error", (data: any) => {
                    setError(data?.error || "Huddle room error.");
                });
            } catch {
                setError("Failed to connect to huddle service");
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        if (normalizedCode) init();
        return () => {
            cancelled = true;
            cleanupCall();
        };
    }, [roomCode, router, startCountdown, createPeerConnection, cleanupCall]);

    const toggleMic = () => {
        const next = !isMicOn;
        if (localStreamRef.current) {
            localStreamRef.current.getAudioTracks().forEach((t) => {
                t.enabled = next;
            });
        }
        setIsMicOn(next);
        socketRef.current?.emit("media-state-changed", { roomCode, isMicOn: next, isCamOn });
    };

    const toggleCam = () => {
        if (room?.type === "voice") return;
        const next = !isCamOn;
        if (localStreamRef.current) {
            localStreamRef.current.getVideoTracks().forEach((t) => {
                t.enabled = next;
            });
        }
        setIsCamOn(next);
        socketRef.current?.emit("media-state-changed", { roomCode, isMicOn, isCamOn: next });
    };

    const toggleScreenShare = async () => {
        if (!navigator.mediaDevices?.getDisplayMedia) return;

        if (isSharingScreen) {
            // Revert back to camera track if available
            try {
                const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
                const camTrack = camStream.getVideoTracks()[0];
                if (camTrack && localStreamRef.current) {
                    const oldTrack = localStreamRef.current.getVideoTracks()[0];
                    if (oldTrack) {
                        localStreamRef.current.removeTrack(oldTrack);
                        oldTrack.stop();
                    }
                    localStreamRef.current.addTrack(camTrack);
                    peersRef.current.forEach((pc) => {
                        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
                        sender?.replaceTrack(camTrack);
                    });
                    setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
                }
            } catch {}
            setIsSharingScreen(false);
            return;
        }

        try {
            const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
            const screenTrack = screenStream.getVideoTracks()[0];
            if (!screenTrack) return;

            if (localStreamRef.current) {
                const oldTrack = localStreamRef.current.getVideoTracks()[0];
                if (oldTrack) {
                    localStreamRef.current.removeTrack(oldTrack);
                    oldTrack.stop();
                }
                localStreamRef.current.addTrack(screenTrack);
                setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
            } else {
                localStreamRef.current = screenStream;
                setLocalStream(screenStream);
            }

            peersRef.current.forEach((pc) => {
                const sender = pc.getSenders().find((s) => s.track?.kind === "video");
                if (sender) {
                    sender.replaceTrack(screenTrack);
                } else {
                    pc.addTrack(screenTrack, localStreamRef.current!);
                }
            });

            screenTrack.onended = () => {
                setIsSharingScreen(false);
            };
            setIsSharingScreen(true);
            setIsCamOn(true);
        } catch {}
    };

    const sendChat = (e: React.FormEvent) => {
        e.preventDefault();
        const text = chatInput.trim();
        if (!text || !socketRef.current) return;
        socketRef.current.emit("room-chat-message", {
            roomCode,
            text,
            senderName: userNameRef.current,
        });
        setChatInput("");
    };

    const copyRoomCode = () => {
        navigator.clipboard?.writeText(roomCode);
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
    };

    const formatTimeLeft = (ms: number) => {
        const totalSecs = Math.floor(ms / 1000);
        if (totalSecs <= 0) return "EXPIRED";
        const mins = Math.floor(totalSecs / 60);
        const secs = totalSecs % 60;
        return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    };

    const isVoiceOnly = room?.type === "voice";
    const totalParticipants = 1 + remotePeers.length;

    return (
        <div
            style={{
                width: "100vw",
                height: "100vh",
                background: "#000000",
                color: "#FFFFFF",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
            }}
        >
            {loading ? (
                <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
                    <RefreshCw size={24} style={{ color: "#FFFFFF" }} className="animate-spin" />
                    <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: "0.1em", textTransform: "uppercase", color: "#A1A1AA", margin: 0 }}>
                        Connecting to Huddle Session...
                    </p>
                </div>
            ) : error ? (
                <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
                    <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, fontWeight: 600, color: "#EF4444", margin: 0 }}>{error}</p>
                    <button
                        onClick={handleLeave}
                        style={{
                            padding: "10px 20px",
                            background: "#0C0C0E",
                            border: "1px solid #1E1E22",
                            borderRadius: "12px",
                            color: "#FFFFFF",
                            fontFamily: "'JetBrains Mono', monospace",
                            fontSize: 11,
                            fontWeight: 600,
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                            cursor: "pointer",
                        }}
                    >
                        Back to Huddles
                    </button>
                </div>
            ) : (
                <>
                    {/* Top Bar */}
                    <header
                        style={{
                            height: 60,
                            padding: "0 20px",
                            borderBottom: "1px solid #1E1E22",
                            background: "#000000",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                            flexShrink: 0,
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span
                                style={{
                                    padding: "5px 10px",
                                    borderRadius: "10px",
                                    background: "#0C0C0E",
                                    border: "1px solid #1E1E22",
                                    fontFamily: "'JetBrains Mono', monospace",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "#FFFFFF",
                                }}
                            >
                                {isVoiceOnly ? "VOICE" : "VIDEO"} · {roomCode}
                            </span>
                            <button
                                onClick={copyRoomCode}
                                title="Copy room code"
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 5,
                                    padding: "5px 10px",
                                    borderRadius: "10px",
                                    background: "#0C0C0E",
                                    border: "1px solid #1E1E22",
                                    color: "#A1A1AA",
                                    fontSize: 11,
                                    cursor: "pointer",
                                }}
                            >
                                {copiedCode ? <Check size={12} color="#10B981" /> : <Copy size={12} />}
                                {copiedCode ? "Copied" : "Copy"}
                            </button>
                        </div>

                        {/* Timer */}
                        <div
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                padding: "6px 14px",
                                borderRadius: "10px",
                                background: "#0C0C0E",
                                border: "1px solid #1E1E22",
                            }}
                        >
                            <Clock size={12} color={timeLeft !== null ? "#10B981" : "#A1A1AA"} />
                            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, fontWeight: 700, color: "#FFFFFF" }}>
                                {timeLeft !== null ? `REMAINING: ${formatTimeLeft(timeLeft)}` : "WAITING FOR PEER"}
                            </span>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                    padding: "6px 10px",
                                    borderRadius: "10px",
                                    background: socketConnected ? "rgba(16,185,129,0.12)" : "rgba(245,158,11,0.12)",
                                    border: `1px solid ${socketConnected ? "rgba(16,185,129,0.35)" : "rgba(245,158,11,0.35)"}`,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    fontFamily: "'JetBrains Mono', monospace",
                                    color: socketConnected ? "#10B981" : "#F59E0B",
                                }}
                            >
                                {socketConnected ? "LIVE" : "SYNC"}
                            </span>
                            <span
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                    padding: "6px 10px",
                                    borderRadius: "10px",
                                    background: "#0C0C0E",
                                    border: "1px solid #1E1E22",
                                    fontSize: 11,
                                    fontFamily: "'JetBrains Mono', monospace",
                                    color: "#A1A1AA",
                                }}
                            >
                                <Users size={12} /> {totalParticipants}
                            </span>
                        </div>
                    </header>

                    {mediaWarning && (
                        <div style={{ padding: "8px 20px", background: "#121216", borderBottom: "1px solid #1E1E22", fontSize: 12, color: "#A1A1AA", textAlign: "center" }}>
                            {mediaWarning}
                        </div>
                    )}

                    {/* Main Stage + Optional Chat */}
                    <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
                        <div
                            style={{
                                flex: 1,
                                padding: 20,
                                display: "grid",
                                gridTemplateColumns: totalParticipants === 1 ? "minmax(0, 720px)" : "repeat(auto-fit, minmax(320px, 1fr))",
                                justifyContent: "center",
                                alignContent: "center",
                                gap: 16,
                                overflowY: "auto",
                            }}
                        >
                            <MediaTile
                                stream={localStream}
                                label={`${userNameRef.current} (You)`}
                                muted={true}
                                isMicOn={isMicOn}
                                isCamOn={isCamOn}
                                isVoiceOnly={isVoiceOnly}
                            />
                            {remotePeers.map((peer) => (
                                <MediaTile
                                    key={peer.socketId}
                                    stream={peer.stream}
                                    label={peer.userName}
                                    muted={false}
                                    isMicOn={peer.isMicOn}
                                    isCamOn={peer.isCamOn}
                                    isVoiceOnly={isVoiceOnly}
                                />
                            ))}
                        </div>

                        {chatOpen && (
                            <aside
                                style={{
                                    width: 320,
                                    borderLeft: "1px solid #1E1E22",
                                    background: "#0C0C0E",
                                    display: "flex",
                                    flexDirection: "column",
                                }}
                            >
                                <div style={{ padding: "14px 16px", borderBottom: "1px solid #1E1E22", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, fontWeight: 700 }}>HUDDLE CHAT</span>
                                    <button onClick={() => setChatOpen(false)} style={{ background: "none", border: "none", color: "#A1A1AA", cursor: "pointer" }}>
                                        <X size={15} />
                                    </button>
                                </div>
                                <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                                    {chatMessages.length === 0 ? (
                                        <p style={{ fontSize: 12, color: "#71717A", textAlign: "center", marginTop: 24 }}>No messages yet.</p>
                                    ) : (
                                        chatMessages.map((m) => (
                                            <div
                                                key={m.id}
                                                style={{
                                                    padding: "10px 12px",
                                                    borderRadius: "12px",
                                                    background: "#121216",
                                                    border: "1px solid #1E1E22",
                                                }}
                                            >
                                                <div style={{ fontSize: 10, fontFamily: "'JetBrains Mono', monospace", color: "#A1A1AA", marginBottom: 4 }}>
                                                    {m.senderName}
                                                </div>
                                                <div style={{ fontSize: 13, color: "#FFFFFF", wordBreak: "break-word" }}>{m.text}</div>
                                            </div>
                                        ))
                                    )}
                                </div>
                                <form onSubmit={sendChat} style={{ padding: 12, borderTop: "1px solid #1E1E22", display: "flex", gap: 8 }}>
                                    <input
                                        value={chatInput}
                                        onChange={(e) => setChatInput(e.target.value)}
                                        placeholder="Send a message..."
                                        style={{
                                            flex: 1,
                                            padding: "8px 12px",
                                            borderRadius: "10px",
                                            background: "#121216",
                                            border: "1px solid #1E1E22",
                                            color: "#FFFFFF",
                                            fontSize: 12,
                                            outline: "none",
                                        }}
                                    />
                                    <button
                                        type="submit"
                                        style={{
                                            padding: "8px 12px",
                                            borderRadius: "10px",
                                            background: "#FFFFFF",
                                            color: "#000000",
                                            border: "none",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        }}
                                    >
                                        <Send size={14} />
                                    </button>
                                </form>
                            </aside>
                        )}
                    </div>

                    {/* Bottom Controls */}
                    <footer
                        style={{
                            padding: "14px 20px",
                            borderTop: "1px solid #1E1E22",
                            background: "#000000",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 12,
                            flexShrink: 0,
                        }}
                    >
                        <button
                            onClick={toggleMic}
                            style={{
                                padding: "10px 16px",
                                borderRadius: "12px",
                                background: isMicOn ? "#0C0C0E" : "rgba(239,68,68,0.16)",
                                border: `1px solid ${isMicOn ? "#1E1E22" : "rgba(239,68,68,0.4)"}`,
                                color: isMicOn ? "#FFFFFF" : "#EF4444",
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                fontSize: 12,
                                fontWeight: 600,
                            }}
                        >
                            {isMicOn ? <Mic size={16} /> : <MicOff size={16} />}
                            {isMicOn ? "Mute" : "Unmute"}
                        </button>

                        {!isVoiceOnly && (
                            <button
                                onClick={toggleCam}
                                style={{
                                    padding: "10px 16px",
                                    borderRadius: "12px",
                                    background: isCamOn ? "#0C0C0E" : "rgba(239,68,68,0.16)",
                                    border: `1px solid ${isCamOn ? "#1E1E22" : "rgba(239,68,68,0.4)"}`,
                                    color: isCamOn ? "#FFFFFF" : "#EF4444",
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 8,
                                    fontSize: 12,
                                    fontWeight: 600,
                                }}
                            >
                                {isCamOn ? <Video size={16} /> : <VideoOff size={16} />}
                                {isCamOn ? "Stop Video" : "Start Video"}
                            </button>
                        )}

                        {!isVoiceOnly && (
                            <button
                                onClick={toggleScreenShare}
                                style={{
                                    padding: "10px 16px",
                                    borderRadius: "12px",
                                    background: isSharingScreen ? "#FFFFFF" : "#0C0C0E",
                                    border: "1px solid #1E1E22",
                                    color: isSharingScreen ? "#000000" : "#FFFFFF",
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 8,
                                    fontSize: 12,
                                    fontWeight: 600,
                                }}
                            >
                                <MonitorUp size={16} />
                                {isSharingScreen ? "Stop Share" : "Share Screen"}
                            </button>
                        )}

                        <button
                            onClick={() => setChatOpen((v) => !v)}
                            style={{
                                padding: "10px 16px",
                                borderRadius: "12px",
                                background: chatOpen ? "#FFFFFF" : "#0C0C0E",
                                border: "1px solid #1E1E22",
                                color: chatOpen ? "#000000" : "#FFFFFF",
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                fontSize: 12,
                                fontWeight: 600,
                            }}
                        >
                            <MessageSquare size={16} />
                            Chat
                        </button>

                        <button
                            onClick={handleLeave}
                            style={{
                                padding: "10px 18px",
                                borderRadius: "12px",
                                background: "#EF4444",
                                border: "none",
                                color: "#FFFFFF",
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                fontSize: 12,
                                fontWeight: 700,
                            }}
                        >
                            <PhoneOff size={16} />
                            Leave
                        </button>
                    </footer>
                </>
            )}
        </div>
    );
}

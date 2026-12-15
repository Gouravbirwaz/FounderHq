import { io, Socket } from "socket.io-client";

/**
 * Resolve the Huddle signaling & room REST base URL across local dev, LAN, ngrok, and Kubernetes ingress.
 */
export function getHuddleServiceUrl(): string {
    const explicit = (process.env.NEXT_PUBLIC_HUDDLE_SERVICE_URL || "").trim().replace(/\/+$/, "");
    if (explicit) {
        return explicit.replace(/\/(rooms|messages)$/, "");
    }

    if (typeof window !== "undefined") {
        const { protocol, hostname, origin } = window.location;
        if (protocol === "https:") {
            const apiEnv = (process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
            if (apiEnv.startsWith("https://")) {
                return apiEnv.replace(/\/(server|api\/v1)$/, "");
            }
            return origin;
        }
        if (hostname) {
            return `http://${hostname}:5001`;
        }
    }

    return "http://localhost:5001";
}

/**
 * Build WebRTC ICE server configuration with STUN pool and optional TURN relay from env.
 */
export function getHuddleIceServers(): RTCConfiguration {
    const iceServers: RTCIceServer[] = [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun2.l.google.com:19302" },
        { urls: "stun:stun3.l.google.com:19302" },
        { urls: "stun:stun4.l.google.com:19302" },
    ];

    const turnRaw = (process.env.NEXT_PUBLIC_TURN_URL || "").trim();
    if (turnRaw) {
        const turnUrls = turnRaw
            .split(",")
            .map((u) => u.trim())
            .filter(Boolean);
        if (turnUrls.length > 0) {
            const turnServer: RTCIceServer = {
                urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
            };
            if (process.env.NEXT_PUBLIC_TURN_USERNAME) {
                turnServer.username = process.env.NEXT_PUBLIC_TURN_USERNAME;
            }
            if (process.env.NEXT_PUBLIC_TURN_CREDENTIAL) {
                turnServer.credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;
            }
            iceServers.push(turnServer);
        }
    }

    return {
        iceServers,
        iceCandidatePoolSize: 10,
    };
}

/**
 * Create an authenticated Socket.IO client connected to the Huddle signaling service.
 */
export function createHuddleSocket(token: string): Socket {
    return io(getHuddleServiceUrl(), {
        auth: { token },
        transports: ["websocket", "polling"],
        extraHeaders: {
            "ngrok-skip-browser-warning": "true",
        },
        reconnectionAttempts: 8,
        timeout: 15000,
    });
}

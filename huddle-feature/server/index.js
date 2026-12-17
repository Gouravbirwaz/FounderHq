require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const roomRoutes = require('./routes/rooms');
const messageRoutes = require('./routes/messages');
const { authenticateSocket } = require('./middleware/auth');
const Room = require('./models/Room');
const Participant = require('./models/Participant');
const ActivityLog = require('./models/ActivityLog');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST']
    }
});

// Configure Redis adapter for horizontal scaling if REDIS_URL is provided
const REDIS_URL = process.env.REDIS_URL;
if (REDIS_URL) {
    const { createClient } = require('redis');
    const { createAdapter } = require('@socket.io/redis-adapter');
    const pubClient = createClient({ url: REDIS_URL });
    const subClient = pubClient.duplicate();
    
    Promise.all([pubClient.connect(), subClient.connect()]).then(() => {
        io.adapter(createAdapter(pubClient, subClient));
        console.log('Connected to Redis Adapter for Socket.io scaling inside huddle-feature!');
    }).catch(err => {
        console.error('Redis adapter connection failed in huddle-feature:', err);
    });
}

app.use(cors());
app.use(express.json());

// Health & Routes
app.get('/', (req, res) => {
    res.json({ service: 'huddle-service', status: 'ok' });
});
app.get('/health', (req, res) => {
    res.json({
        status: mongoose.connection.readyState === 1 ? 'healthy' : 'degraded',
        mongoState: mongoose.connection.readyState,
    });
});
app.use('/rooms', roomRoutes);
app.use('/messages', messageRoutes);


// MongoDB Connection
function withLocalDirectConnection(uri) {
    try {
        const parsed = new URL(uri);
        if (
            (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
            !parsed.searchParams.has('directConnection') &&
            !parsed.searchParams.has('replicaSet')
        ) {
            parsed.searchParams.set('directConnection', 'true');
            return parsed.toString();
        }
    } catch (_) {}
    return uri;
}

const MONGO_URI = withLocalDirectConnection(process.env.MONGO_URI || 'mongodb://localhost:27017/huddle_db');
mongoose.connect(MONGO_URI)
    .then(() => console.log('Connected to MongoDB'))
    .catch(err => console.error('MongoDB connection error:', err));

// Signaling Server (Socket.io)
io.use(authenticateSocket);

const userSockets = new Map(); // userId -> socketId

io.on('connection', (socket) => {
    console.log('User connected:', socket.user.id);
    userSockets.set(socket.user.id, socket.id);

    socket.on('send-message', async ({ conversationId, receiverId, text }) => {
        try {
            const Message = require('./models/Message');
            const Conversation = require('./models/Conversation');

            let targetReceiverId = receiverId;
            if (!targetReceiverId) {
                const conversation = await Conversation.findById(conversationId);
                if (conversation && conversation.participants) {
                    targetReceiverId = conversation.participants.find(id => id !== socket.user.id);
                    // Fallback to self-chat if there is only one participant or both are same
                    if (!targetReceiverId) {
                        targetReceiverId = conversation.participants[0] || socket.user.id;
                    }
                }
            }

            if (!targetReceiverId) {
                console.error(`Validation Error: receiverId is required and could not be resolved for conversationId: ${conversationId}`);
                socket.emit('message-error', { error: 'receiverId is required and could not be resolved' });
                return;
            }

            const message = new Message({
                conversationId,
                senderId: socket.user.id,
                receiverId: targetReceiverId,
                text
            });
            await message.save();

            // Update conversation preview
            await Conversation.findByIdAndUpdate(conversationId, {
                lastMessage: {
                    text,
                    senderId: socket.user.id,
                    timestamp: new Date()
                },
                updatedAt: new Date()
            });

            // Emit to receiver if online
            const receiverSocketId = userSockets.get(targetReceiverId);
            if (receiverSocketId) {
                io.to(receiverSocketId).emit('receive-message', message);
            }

            // Emit back to sender (for multi-device sync or just confirmation)
            socket.emit('message-sent', message);
        } catch (err) {
            console.error('Error sending message:', err);
            socket.emit('message-error', { error: err.message });
        }
    });

    socket.on('join-room', async ({ roomCode: rawRoomCode, userName }) => {
        const roomCode = (rawRoomCode || '').trim().toUpperCase();
        if (!roomCode) {
            socket.emit('room-error', { error: 'Invalid room code.' });
            return;
        }

        const dbRoom = await Room.findOne({ roomCode });
        if (dbRoom) {
            if (!dbRoom.active) {
                console.log(`Rejecting join to inactive room: ${roomCode}`);
                socket.emit('room-error', { error: 'This huddle has already ended.' });
                return;
            }
            if (dbRoom.startedAt) {
                const elapsed = Date.now() - new Date(dbRoom.startedAt).getTime();
                const totalDuration = (dbRoom.durationMinutes || 30) * 60 * 1000;
                if (elapsed >= totalDuration) {
                    dbRoom.active = false;
                    dbRoom.endedAt = new Date();
                    await dbRoom.save();
                    console.log(`Rejecting join to expired room: ${roomCode}`);
                    socket.emit('room-error', { error: 'This huddle has already expired.' });
                    return;
                }
            }
        }

        socket.join(roomCode);
        socket.userName = userName || `User ${socket.user.id.substring(0, 5)}`;
        console.log(`User ${socket.user.id} (${socket.userName}) joining room ${roomCode}`);

        // Track participant (use socketId as primary tracking for signaling)
        await Participant.findOneAndUpdate(
            { socketId: socket.id },
            { roomCode, userId: socket.user.id },
            { upsert: true }
        );

        // Update room participants list
        // Note: We use $addToSet to deduplicate userId for the room's participant list
        await Room.findOneAndUpdate(
            { roomCode },
            { $addToSet: { participants: socket.user.id }, lastActivityAt: Date.now() }
        );

        // Log activity
        await new ActivityLog({ roomCode, userId: socket.user.id, action: 'join' }).save();

        // Broadcast to others in room
        const room = io.sockets.adapter.rooms.get(roomCode);
        const participantCount = room ? room.size : 0;
        console.log(`Room ${roomCode} now has ${participantCount} sockets.`);

        if (dbRoom) {
            // Start timer when second user joins
            if (participantCount >= 2 && !dbRoom.startedAt) {
                dbRoom.startedAt = new Date();
                await dbRoom.save();
                console.log(`Room ${roomCode} active! Starting timer for ${dbRoom.durationMinutes} minutes.`);

                io.to(roomCode).emit('room-timer-started', {
                    startedAt: dbRoom.startedAt,
                    durationMinutes: dbRoom.durationMinutes
                });

                // Set immediate timeout for this room
                const delay = dbRoom.durationMinutes * 60 * 1000;
                setTimeout(() => checkExpirations(roomCode), delay);
            } else if (dbRoom.startedAt) {
                // Timer is already running
                socket.emit('room-timer-status', {
                    startedAt: dbRoom.startedAt,
                    durationMinutes: dbRoom.durationMinutes
                });
            }
        }

        // Notify others
        socket.to(roomCode).emit('user-joined', { userId: socket.user.id, socketId: socket.id, userName: socket.userName });

        // IMPORTANT: Return currently active participants to the joiner
        // Filter out current user's socket so they don't call themselves
        const currentParticipants = [];
        if (room) {
            for (const socketId of room) {
                if (socketId !== socket.id) {
                    const s = io.sockets.sockets.get(socketId);
                    currentParticipants.push({
                        socketId: socketId,
                        userId: s ? s.user.id : null,
                        userName: s ? s.userName : null
                    });
                }
            }
        }

        // Acknowledge join and send list
        const peerList = currentParticipants.map(p => p.socketId).join(', ');
        console.log(`Sending 'room-joined' to ${socket.id} with ${currentParticipants.length} peers: [${peerList}]`);
        socket.emit('room-joined', {
            participants: currentParticipants,
            participantCount: participantCount
        });
    });

    socket.on('ping-signaling', ({ to }) => {
        console.log(`Relaying signaling ping from ${socket.id} to ${to}`);
        socket.to(to).emit('pong-signaling', { from: socket.id });
    });

    socket.on('offer', ({ to, offer }) => {
        console.log(`Relaying offer from ${socket.id} to ${to}`);
        socket.to(to).emit('offer', {
            from: socket.id,
            offer,
            userName: socket.userName,
            userId: socket.user?.id,
        });
    });

    socket.on('answer', ({ to, answer }) => {
        console.log(`Relaying answer from ${socket.id} to ${to}`);
        socket.to(to).emit('answer', { from: socket.id, answer });
    });

    socket.on('ice-candidate', ({ to, candidate }) => {
        console.log(`Relaying ICE candidate from ${socket.id} to ${to}`);
        socket.to(to).emit('ice-candidate', { from: socket.id, candidate });
    });

    socket.on('room-chat-message', ({ roomCode: rawRoomCode, text, senderName }) => {
        const roomCode = (rawRoomCode || '').trim().toUpperCase();
        if (!roomCode || !text) return;
        io.to(roomCode).emit('room-chat-message', {
            senderId: socket.user.id,
            senderName: senderName || socket.userName || `User ${socket.user.id.substring(0, 5)}`,
            text,
            timestamp: new Date()
        });
    });

    socket.on('media-state-changed', ({ roomCode: rawRoomCode, isMicOn, isCamOn }) => {
        const roomCode = (rawRoomCode || '').trim().toUpperCase();
        if (!roomCode) return;
        socket.to(roomCode).emit('media-state-changed', {
            socketId: socket.id,
            isMicOn,
            isCamOn
        });
    });

    socket.on('leave-room', async ({ roomCode: rawRoomCode }) => {
        const roomCode = (rawRoomCode || '').trim().toUpperCase();
        await handleLeave(socket, roomCode);
    });

    socket.on('disconnect', async () => {
        // Find rooms user was in and cleanup
        const participants = await Participant.find({ socketId: socket.id });
        for (const p of participants) {
            await handleLeave(socket, p.roomCode);
        }
        console.log('User disconnected:', socket.user.id);
        userSockets.delete(socket.user.id);
    });
});

async function checkExpirations(specificRoomCode = null) {
    const query = specificRoomCode ? { roomCode: specificRoomCode, active: true } : { active: true, startedAt: { $exists: true } };
    const activeRooms = await Room.find(query);
    const now = Date.now();

    for (const room of activeRooms) {
        if (!room.startedAt) continue;

        const startedAt = new Date(room.startedAt).getTime();
        const durationMs = (room.durationMinutes || 30) * 60 * 1000;

        if (now - startedAt >= durationMs) {
            room.active = false;
            room.endedAt = new Date();
            await room.save();

            console.log(`Room ${room.roomCode} expired and terminated.`);
            io.to(room.roomCode).emit('room-ended', { reason: 'duration_expired' });

            // Disconnect all sockets in that room
            const socketRoom = io.sockets.adapter.rooms.get(room.roomCode);
            if (socketRoom) {
                for (const socketId of socketRoom) {
                    const s = io.sockets.sockets.get(socketId);
                    if (s) {
                        s.emit('room-error', { error: 'This huddle call has expired.' });
                        s.leave(room.roomCode);
                    }
                }
            }
        }
    }
}

async function handleLeave(socket, roomCode) {
    if (!roomCode) return;
    try {
        console.log(`User ${socket.user?.id || 'unknown'} leaving room ${roomCode}`);
        
        // Remove from current active participants
        await Participant.deleteOne({ socketId: socket.id, roomCode });
        
        // Log activity
        if (socket.user?.id) {
            await new ActivityLog({ roomCode, userId: socket.user.id, action: 'leave' }).save();
        }
        
        // Notify peers in the room
        socket.to(roomCode).emit('user-left', { 
            socketId: socket.id, 
            userId: socket.user?.id,
            userName: socket.userName
        });
        
        // Leave the socket.io room
        socket.leave(roomCode);
    } catch (err) {
        console.error('Error handling leave:', err);
    }
}

// Room Cleanup Logic (runs every 5 minutes)
setInterval(async () => {
    // 1. Check for time-based expiration for all active rooms
    await checkExpirations();

    // 2. Cleanup highly inactive (abandoned) rooms
    const sixtyMinsAgo = new Date(Date.now() - 60 * 60 * 1000);
    const abandonedRooms = await Room.find({
        active: true,
        lastActivityAt: { $lt: sixtyMinsAgo }
    });

    for (const room of abandonedRooms) {
        room.active = false;
        await room.save();
        console.log(`Auto-ended abandoned room: ${room.roomCode}`);
    }
}, 5 * 60 * 1000);

// Initialize: Run expiration check on startup for persistence after server restart
setTimeout(() => {
    console.log("Running startup room expiration check...");
    checkExpirations().catch(err => console.error("Startup expiration check failed:", err));
}, 5000);

const PORT = process.env.PORT || 5001;
server.listen(PORT, () => {
    console.log(`Huddle Service running on port ${PORT}`);
});

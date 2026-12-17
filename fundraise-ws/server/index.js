require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const { authenticateSocket } = require('./middleware/auth');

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
        console.log('Connected to Redis Adapter for Socket.io scaling inside fundraise-ws!');
    }).catch(err => {
        console.error('Redis adapter connection failed in fundraise-ws:', err);
    });
}

app.use(cors());
app.use(express.json());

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

const MONGO_URI = withLocalDirectConnection(process.env.MONGO_URI || 'mongodb://localhost:27017/founderhq');
mongoose.connect(MONGO_URI)
    .then(() => console.log('Connected to MongoDB'))
    .catch(err => console.error('MongoDB connection error:', err));

// Socket Auth Middleware
io.use(authenticateSocket);

// In-memory tracking of room users
// Room key: 'session:{sessionId}' -> Map(userId -> socketIds Set)
const roomUsers = new Map();
// Socket ID -> { userId, rooms: Set }
const socketMetadata = new Map();

// Helper to get investor count for a session
const getInvestorCount = (sessionId) => {
    const roomKey = `session:${sessionId}`;
    const usersMap = roomUsers.get(roomKey);
    return usersMap ? usersMap.size : 0;
};

// Helper to broadcast investor count to room
const broadcastInvestorCount = (sessionId) => {
    const count = getInvestorCount(sessionId);
    io.to(`session:${sessionId}`).emit('investor-count', { count });
};

io.on('connection', (socket) => {
    console.log(`Fundraise WS: User connected: ${socket.user.id} (${socket.id})`);
    
    socketMetadata.set(socket.id, {
        userId: socket.user.id,
        rooms: new Set()
    });

    socket.on('join-session', async ({ sessionId }) => {
        if (!sessionId) return;
        const roomKey = `session:${sessionId}`;
        
        socket.join(roomKey);
        
        // Track metadata
        const metadata = socketMetadata.get(socket.id);
        if (metadata) {
            metadata.rooms.add(sessionId);
        }

        // Track user in room
        if (!roomUsers.has(roomKey)) {
            roomUsers.set(roomKey, new Map());
        }
        const usersMap = roomUsers.get(roomKey);
        if (!usersMap.has(socket.user.id)) {
            usersMap.set(socket.user.id, new Set());
        }
        usersMap.get(socket.user.id).add(socket.id);

        console.log(`User ${socket.user.id} joined session ${sessionId}. Active users: ${usersMap.size}`);
        
        // Emit current state back to the joiner
        socket.emit('room-state', {
            sessionId,
            investorCount: usersMap.size
        });

        // Broadcast updated count to everyone in room
        broadcastInvestorCount(sessionId);
    });

    socket.on('leave-session', ({ sessionId }) => {
        if (!sessionId) return;
        const roomKey = `session:${sessionId}`;
        
        socket.leave(roomKey);
        
        // Remove room from socket metadata
        const metadata = socketMetadata.get(socket.id);
        if (metadata) {
            metadata.rooms.delete(sessionId);
        }

        // Remove socket from room users
        const usersMap = roomUsers.get(roomKey);
        if (usersMap && usersMap.has(socket.user.id)) {
            const socketIds = usersMap.get(socket.user.id);
            socketIds.delete(socket.id);
            if (socketIds.size === 0) {
                usersMap.delete(socket.user.id);
            }
            if (usersMap.size === 0) {
                roomUsers.delete(roomKey);
            }
        }

        console.log(`User ${socket.user.id} left session ${sessionId}.`);
        broadcastInvestorCount(sessionId);
    });

    socket.on('disconnect', () => {
        console.log(`Fundraise WS: User disconnected: ${socket.user.id} (${socket.id})`);
        
        const metadata = socketMetadata.get(socket.id);
        if (metadata) {
            for (const sessionId of metadata.rooms) {
                const roomKey = `session:${sessionId}`;
                const usersMap = roomUsers.get(roomKey);
                if (usersMap && usersMap.has(socket.user.id)) {
                    const socketIds = usersMap.get(socket.user.id);
                    socketIds.delete(socket.id);
                    if (socketIds.size === 0) {
                        usersMap.delete(socket.user.id);
                    }
                    if (usersMap.size === 0) {
                        roomUsers.delete(roomKey);
                    }
                }
                broadcastInvestorCount(sessionId);
            }
            socketMetadata.delete(socket.id);
        }
    });
});

// Periodic investor count broadcast (every 15s) as backup
setInterval(() => {
    for (const [roomKey, usersMap] of roomUsers.entries()) {
        const sessionId = roomKey.replace('session:', '');
        const count = usersMap.size;
        io.to(roomKey).emit('investor-count', { count });
    }
}, 15000);

// HTTP Routes
app.get('/health', (req, res) => {
    res.json({ status: 'OK', service: 'fundraise-ws', connections: io.engine.clientsCount });
});

// Internal endpoint to emit events (called by backend-python API)
app.post('/emit', (req, res) => {
    const { event, room, data } = req.body;
    
    if (!event || !room) {
        return res.status(400).json({ error: 'event and room are required' });
    }

    console.log(`Internal emit: event=${event}, room=${room}`);
    
    // Broadcast event to target room
    io.to(room).emit(event, data);
    
    return res.json({ status: 'success' });
});

const PORT = process.env.PORT || 5002;
server.listen(PORT, () => {
    console.log(`Fundraise WS Server running on port ${PORT}`);
});

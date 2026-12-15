const express = require('express');
const { v4: uuidv4 } = require('uuid');
const Room = require('../models/Room');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const checkUserTier = async (token) => {
    const urls = [];
    if (process.env.BACKEND_URL) {
        urls.push(process.env.BACKEND_URL);
    }
    urls.push('http://backend:8000');
    urls.push('http://localhost:8000');
    urls.push('http://127.0.0.1:8000');

    for (const url of urls) {
        try {
            const res = await fetch(`${url}/auth/me`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (res.ok) {
                const data = await res.json();
                return data;
            }
        } catch (e) {
            // try next url
        }
    }
    return null;
};

const requireProTier = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Unauthorized' });
    }
    const token = authHeader.split(' ')[1];
    try {
        const userProfile = await checkUserTier(token);
        if (!userProfile) {
            console.warn("⚠️ Core backend unreachable during subscription verification. Gracefully allowing access.");
            return next();
        }
        if (userProfile.is_pro === true) {
            return next();
        }
        return res.status(403).json({
            message: 'Huddle requires a Pro or Scale subscription. Upgrade at /billing to access this feature.'
        });
    } catch (err) {
        console.error("Error in requireProTier:", err);
        next();
    }
};

// Helper to generate 8-char room code
const generateRoomCode = () => {
    return Math.random().toString(36).substring(2, 10).toUpperCase();
};

// Create a room
router.post('/create', authenticate, requireProTier, async (req, res) => {
    try {
        const { type } = req.body;
        const roomCode = generateRoomCode();
        console.log(`Creating room: ${roomCode} for user: ${req.user.id}`);
        const room = new Room({
            roomCode,
            creatorId: req.user.id,
            type,
            participants: [req.user.id]
        });
        await room.save();
        console.log(`Room created successfully: ${roomCode}`);
        res.status(201).json(room);
    } catch (err) {
        console.error(`Error creating room: ${err.message}`);
        res.status(500).json({ error: err.message });
    }
});

// List active rooms (for HuddlePanel)
router.get('/active', authenticate, async (req, res) => {
    try {
        const rooms = await Room.find({ active: true }).sort({ lastActivityAt: -1 }).limit(25);
        res.json(rooms);
    } catch (err) {
        console.error(`Error fetching active rooms: ${err.message}`);
        res.status(500).json({ error: err.message });
    }
});

// Get room details
router.get('/:code', authenticate, async (req, res) => {
    try {
        const roomCode = (req.params.code || '').trim().toUpperCase();
        console.log(`Looking up room with code: ${roomCode}`);
        const room = await Room.findOne({ roomCode });
        if (!room) {
            console.log(`Room NOT found: ${roomCode}`);
            return res.status(404).json({ message: 'Room not found' });
        }
        console.log(`Room found: ${roomCode}`);
        res.json(room);
    } catch (err) {
        console.error(`Error looking up room: ${err.message}`);
        res.status(500).json({ error: err.message });
    }
});

// Join a room (metadata update)
router.post('/:code/join', authenticate, requireProTier, async (req, res) => {
    try {
        const roomCode = (req.params.code || '').trim().toUpperCase();
        const room = await Room.findOne({ roomCode });
        if (!room) return res.status(404).json({ message: 'Room not found' });
        if (!room.active) return res.status(400).json({ message: 'Room is inactive' });

        if (!room.participants.includes(req.user.id)) {
            room.participants.push(req.user.id);
            room.lastActivityAt = Date.now();
            await room.save();
        }
        res.json(room);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// End a room
router.post('/:code/end', authenticate, async (req, res) => {
    try {
        const roomCode = (req.params.code || '').trim().toUpperCase();
        const room = await Room.findOne({ roomCode });
        if (!room) return res.status(404).json({ message: 'Room not found' });
        if (room.creatorId !== req.user.id) return res.status(403).json({ message: 'Forbidden' });

        room.active = false;
        await room.save();
        res.json({ message: 'Room ended' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;

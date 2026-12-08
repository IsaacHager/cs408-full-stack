const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');const {
    login,
    signup,
    DuplicateUserError,
    ValidationError,
    InvalidCredentialsError,
    UnauthorizedError,
} = require('../../utils/authentication');

router.post('/login', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Missing username or password.' });
    }

    try {
        const response = await login(username, password);

        res.cookie('userId', response.id, { httpOnly: true, sameSite: 'Strict' });

        return res.json(response);
    } catch (error) {
        if (error instanceof InvalidCredentialsError) {
            return res.status(401).json({ error: error.message });
        } else {
            return res.status(500).json({ error: 'Failed to log in user.' });
        }
    }

});

router.post('/logout', (req, res) => {
    res.clearCookie('userId', { httpOnly: true, sameSite: 'Strict' });
    return res.json({ message: 'User logged out successfully.' });
});

router.post('/signup', async (req, res) => {
    const { username, password } = req.body;

    try {
        await signup(username, password);
        res.status(201).send();
    } catch (error) {
        if (error instanceof ValidationError) {
            res.status(400).json({ error: error.message });
        } else if (error instanceof DuplicateUserError) {
            res.status(409).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to sign up user.' });
        }
    }
});

router.get('/sync', async (req, res) => {
    try {
        const userId = req.cookies?.userId;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const db = mongoose.connection.db;

        const userDoc = await db.collection('users').findOneAndUpdate(
            { userId },
            { $set: { lastLogin: new Date() } },
            { returnDocument: 'after' }
        );

        const resolvedUser = userDoc?.value || userDoc;

        if (!resolvedUser) {
            res.clearCookie('userId', { httpOnly: true, sameSite: 'Strict' });
            return res.status(401).json({ error: 'Unauthorized: Invalid session.' });
        }

        return res.json({
            id: resolvedUser.userId,
            name: resolvedUser.name,
            hasCanvasToken: !!resolvedUser.hasCanvasToken,
            canvasDomain: resolvedUser.canvasDomain || null,
        });
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});

module.exports = router;

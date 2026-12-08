const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

class DuplicateUserError extends Error {
    constructor(message) {
        super(message);
        this.name = 'DuplicateUserError';
    }
}

class UserNotFoundError extends Error {
    constructor(message) {
        super(message);
        this.name = 'UserNotFoundError';
    }
}

class ValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ValidationError';
    }
}

class InvalidCredentialsError extends Error {
    constructor(message) {
        super(message);
        this.name = 'InvalidCredentialsError';
    }
}

class UnauthorizedError extends Error {
    constructor(message) {
        super(message);
        this.name = 'UnauthorizedError';
    }
}

async function findUserById(userId) {
    if (!userId) {
        throw new ValidationError('Missing user ID.');
    }
    const db = mongoose.connection.db;
    const userInDb = await db.collection('users').findOne({ userId });
    if (!userInDb) {
        throw new UserNotFoundError('User not in database.')
    }
    return userInDb;
}

function validateCredentials(username, password) {
    if (typeof username !== 'string' || !/^[a-zA-Z0-9_-]{3,20}$/.test(username)) {
        throw new ValidationError('Username must be 3–20 characters (letters, numbers, underscores, or hyphens).');
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 50) {
        throw new ValidationError('Password must be 6–50 characters.');
    }
}

async function login(username, password) {
    const db = mongoose.connection.db;

    const userInDb = await db.collection('users').findOne({ name: username });

    if (!userInDb) {
        throw new InvalidCredentialsError('Invalid username or password.');
    }

    if (!bcrypt.compareSync(password, userInDb.passwordHash)) {
        throw new InvalidCredentialsError('Invalid username or password.');
    }

    return {
        id: userInDb.userId,
        name: userInDb.name,
        canvasDomain: userInDb.canvasDomain || null,
        hasCanvasToken: !!userInDb.canvasToken,
    };
}

async function signup(username, password) {
    const db = mongoose.connection.db;

    if (!username || !password) {
        throw new ValidationError('Missing required fields for signup.');
    }

    validateCredentials(username, password);

    const existingUser = await db.collection('users').findOne({ name: username });
    if (existingUser) {
        throw new DuplicateUserError('User with this username already exists.');
    }

    const passwordHash = bcrypt.hashSync(password, 10);

    const newUser = {
        userId: new mongoose.Types.ObjectId().toString(),
        name: username,
        passwordHash: passwordHash,
        canvasDomain: null,
        canvasToken: null,
        hasCanvasToken: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastLogin: new Date(),
    };

    await db.collection('users').insertOne(newUser);
}
module.exports = { login, signup, findUserById, DuplicateUserError, UserNotFoundError, ValidationError, InvalidCredentialsError, UnauthorizedError };
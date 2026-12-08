const request = require('supertest');
const app = require('../app');
const { connectTestDb, clearTestDb, closeTestDb } = require('./setupDb');

// Required by utils/encryption.js (32-byte / 64-hex-char AES-256-GCM key)
process.env.ENCRYPTION_KEY =
  process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

beforeAll(async () => {
  await connectTestDb();
});

afterEach(async () => {
  await clearTestDb();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await closeTestDb();
});

describe('Account, Authentication & External LMS Credentials', () => {
  const validUser = {
    username: 'student_user-01',
    password: 'securePassword123',
  };

  test('enforces registration validation, duplicate rejection, and login authentication standards', async () => {
    // 1. Missing required fields -> 400 Bad Request
    const missingFieldsRes = await request(app)
      .post('/api/auth/signup')
      .send({ username: validUser.username });
    expect(missingFieldsRes.status).toBe(400);

    // 2. Username format & length constraints (3–20 alphanumeric, underscore, hyphen) -> 400
    const invalidUsernameRes = await request(app)
      .post('/api/auth/signup')
      .send({ username: 'ab', password: validUser.password });
    expect(invalidUsernameRes.status).toBe(400);

    const invalidCharsRes = await request(app)
      .post('/api/auth/signup')
      .send({ username: 'invalid@user!', password: validUser.password });
    expect(invalidCharsRes.status).toBe(400);

    // 3. Password length constraints (6–50 characters) -> 400
    const shortPasswordRes = await request(app)
      .post('/api/auth/signup')
      .send({ username: validUser.username, password: '12345' });
    expect(shortPasswordRes.status).toBe(400);

    // 4. Valid registration -> 201 Created
    const validSignupRes = await request(app)
      .post('/api/auth/signup')
      .send(validUser);
    expect(validSignupRes.status).toBe(201);

    // 5. Duplicate username -> 409 Conflict
    const duplicateSignupRes = await request(app)
      .post('/api/auth/signup')
      .send(validUser);
    expect(duplicateSignupRes.status).toBe(409);

    // 6. Missing login credentials -> 400 Bad Request
    const missingLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: validUser.username });
    expect(missingLoginRes.status).toBe(400);

    // 7. Invalid credentials (wrong password or nonexistent user) -> 401 Unauthorized
    const wrongPasswordRes = await request(app)
      .post('/api/auth/login')
      .send({ username: validUser.username, password: 'wrongPassword123' });
    expect(wrongPasswordRes.status).toBe(401);

    const unknownUserRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'nonexistent_user', password: validUser.password });
    expect(unknownUserRes.status).toBe(401);

    // 8. Valid login -> 200 OK, sets HttpOnly session cookie, returns sanitized profile
    const validLoginRes = await request(app)
      .post('/api/auth/login')
      .send(validUser);
    expect(validLoginRes.status).toBe(200);
    expect(validLoginRes.body).toMatchObject({
      name: validUser.username,
      canvasDomain: null,
      hasCanvasToken: false,
    });
    expect(validLoginRes.body.id).toBeDefined();
    expect(validLoginRes.body.password).toBeUndefined();
    expect(validLoginRes.body.passwordHash).toBeUndefined();

    const cookies = validLoginRes.headers['set-cookie']?.join('; ') || '';
    expect(cookies).toContain('HttpOnly');
  });

  test('enforces authenticated session sync, blocks query/cookie spoofing, and invalidates on logout', async () => {
    const agent = request.agent(app);

    // 1. Unauthenticated session sync -> 401 Unauthorized
    const unauthSyncRes = await agent.get('/api/auth/sync');
    expect(unauthSyncRes.status).toBe(401);

    // 2. Register and log in with persistent cookie agent
    await agent.post('/api/auth/signup').send(validUser).expect(201);
    const loginRes = await agent.post('/api/auth/login').send(validUser).expect(200);
    const realUserId = loginRes.body.id;

    // 3. Query-parameter spoofing without session cookie -> 401 Unauthorized
    const querySpoofRes = await request(app).get(`/api/auth/sync?userId=${realUserId}`);
    expect(querySpoofRes.status).toBe(401);

    // 4. Forged/nonexistent userId cookie spoofing -> 401 Unauthorized & clears forged cookie
    const cookieSpoofRes = await request(app)
      .get('/api/auth/sync')
      .set('Cookie', ['userId=forged-nonexistent-user-id']);
    expect(cookieSpoofRes.status).toBe(401);
    const clearedSpoofCookie = cookieSpoofRes.headers['set-cookie']?.join('; ') || '';
    expect(clearedSpoofCookie).toContain('userId=;');

    // 5. Authenticated session sync -> 200 OK with user profile
    const activeSyncRes = await agent.get('/api/auth/sync');
    expect(activeSyncRes.status).toBe(200);
    expect(activeSyncRes.body).toMatchObject({
      id: realUserId,
      name: validUser.username,
      hasCanvasToken: false,
      canvasDomain: null,
    });

    // 6. Logout -> 200 OK, invalidates session so subsequent sync returns 401
    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);

    const postLogoutSyncRes = await agent.get('/api/auth/sync');
    expect(postLogoutSyncRes.status).toBe(401);
  });

  test('verifies external LMS credentials, blocks cross-user spoofing, and persists normalized state', async () => {
    const agentA = request.agent(app);
    await agentA.post('/api/auth/signup').send(validUser).expect(201);
    const loginARes = await agentA.post('/api/auth/login').send(validUser).expect(200);
    const userAId = loginARes.body.id;

    // Create a second user (User B) to test cross-user spoofing
    const userB = { username: 'victim_user-02', password: 'securePassword123' };
    const agentB = request.agent(app);
    await agentB.post('/api/auth/signup').send(userB).expect(201);
    const loginBRes = await agentB.post('/api/auth/login').send(userB).expect(200);
    const userBId = loginBRes.body.id;

    // 1. Unauthenticated attempt to connect Canvas credentials -> 401 Unauthorized
    const unauthConnectRes = await request(app)
      .post('/api/canvas/connect')
      .send({
        userId: userAId,
        canvasDomain: 'canvas.boisestate.edu',
        canvasToken: 'secret-token',
      });
    expect(unauthConnectRes.status).toBe(401);

    // 2. Authenticated cross-user spoofing (User A sends User B's userId) -> 401 Unauthorized
    const crossUserSpoofRes = await agentA
      .post('/api/canvas/connect')
      .send({
        userId: userBId,
        canvasDomain: 'canvas.boisestate.edu',
        canvasToken: 'attacker-token',
      });
    expect(crossUserSpoofRes.status).toBe(401);

    // 3. Missing required fields -> 400 Bad Request
    const missingFieldsRes = await agentA
      .post('/api/canvas/connect')
      .send({ canvasDomain: 'canvas.boisestate.edu' });
    expect(missingFieldsRes.status).toBe(400);

    // 4. Invalid external LMS token (upstream 401) -> 401 Unauthorized, state remains unlinked
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
    });

    const invalidTokenRes = await agentA
      .post('/api/canvas/connect')
      .send({
        canvasDomain: 'canvas.boisestate.edu',
        canvasToken: 'invalid-token',
      });
    expect(invalidTokenRes.status).toBe(401);

    const syncAfterFail = await agentA.get('/api/auth/sync').expect(200);
    expect(syncAfterFail.body.hasCanvasToken).toBe(false);

    // 5. Unreachable / timed-out external LMS -> 504 Gateway Timeout
    const timeoutError = new Error('The operation was aborted due to timeout');
    timeoutError.name = 'TimeoutError';
    global.fetch = jest.fn().mockRejectedValueOnce(timeoutError);

    const timeoutRes = await agentA
      .post('/api/canvas/connect')
      .send({
        canvasDomain: 'canvas.boisestate.edu',
        canvasToken: 'valid-token-123',
      });
    expect(timeoutRes.status).toBe(504);

    // 6. Valid LMS verification (relying on session cookie, omitting body userId) -> 200 OK
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: 4242, name: 'Student User' }),
    });

    const validConnectRes = await agentA
      .post('/api/canvas/connect')
      .send({
        canvasDomain: 'https://canvas.boisestate.edu/',
        canvasToken: 'secret-canvas-token-999',
      });
    expect(validConnectRes.status).toBe(200);
    expect(JSON.stringify(validConnectRes.body)).not.toContain('secret-canvas-token-999');

    // Verify User A's state updated and User B remained completely unaffected
    const syncAfterSuccessA = await agentA.get('/api/auth/sync').expect(200);
    expect(syncAfterSuccessA.body).toMatchObject({
      id: userAId,
      hasCanvasToken: true,
      canvasDomain: 'canvas.boisestate.edu',
    });
    expect(syncAfterSuccessA.body.canvasToken).toBeUndefined();

    const syncUserB = await agentB.get('/api/auth/sync').expect(200);
    expect(syncUserB.body.hasCanvasToken).toBe(false);
  });
});
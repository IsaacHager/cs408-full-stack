const request = require('supertest');
const app = require('../app');
const { connectTestDb, clearTestDb, closeTestDb } = require('./setupDb');

// Required by utils/encryption.js (32-byte / 64-hex-char AES-256-GCM key)
process.env.ENCRYPTION_KEY =
  process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

beforeAll(async () => {
  await connectTestDb();
});

// Silence console.error logs so passing tests dont cause clutter
beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  await clearTestDb();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await closeTestDb();
});

// Helper: registers a user, authenticates via HttpOnly session cookie, and links a valid Canvas token
async function createConnectedCanvasAgent(
  username,
  canvasDomain = 'canvas.boisestate.edu',
  canvasToken = 'valid-canvas-bearer-token'
) {
  const password = 'securePassword123';
  const agent = request.agent(app);

  await agent.post('/api/auth/signup').send({ username, password }).expect(201);
  const loginRes = await agent.post('/api/auth/login').send({ username, password }).expect(200);
  const userId = loginRes.body.id;

  // Mock initial Canvas /users/self verification
  global.fetch = jest.fn().mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({ id: 5001, name: username }),
  });

  await agent
    .post('/api/canvas/connect')
    .send({ canvasDomain, canvasToken })
    .expect(200);

  return { agent, userId };
}

describe('External LMS Proxy & Assignment Submission', () => {
  test('enforces authentication and proxies courses, favorites, and assignments with pagination and error handling', async () => {
    const { agent: agentA } = await createConnectedCanvasAgent('canvas_proxy_user');

    // 1. Unauthenticated access to Canvas proxy endpoints -> 401 Unauthorized
    const unauthCourses = await request(app).get('/api/canvas/courses');
    expect(unauthCourses.status).toBe(401);

    const unauthFavorites = await request(app).get('/api/canvas/favorites');
    expect(unauthFavorites.status).toBe(401);

    const unauthAssignments = await request(app).get('/api/canvas/assignments');
    expect(unauthAssignments.status).toBe(401);

    // 2. Accessible courses proxy filters out concluded/date-restricted courses and follows pagination Link headers
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({
          link: '<https://canvas.boisestate.edu/api/v1/courses?page=2>; rel="next"',
        }),
        json: async () => [
          { id: 101, name: 'Active Course 1', workflow_state: 'available' },
          { id: 102, name: 'Concluded Course', workflow_state: 'completed' },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => [
          { id: 103, name: 'Restricted Course', access_restricted_by_date: true },
          { id: 104, name: 'Active Course 2', workflow_state: 'available' },
        ],
      });

    const coursesRes = await agentA.get('/api/canvas/courses').expect(200);
    expect(coursesRes.body).toHaveLength(2);
    expect(coursesRes.body.map((c) => c.id)).toEqual([101, 104]);

    // 3. Favorite / unfavorite courses validation & upstream proxying
    const badFavRes = await agentA
      .post('/api/canvas/favorites')
      .send({ courseIds: 'not-an-array' });
    expect(badFavRes.status).toBe(400);

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 101 }),
    });

    await agentA
      .post('/api/canvas/favorites')
      .send({ courseIds: [101, 104] })
      .expect(200);

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 104 }),
    });

    await agentA
      .delete('/api/canvas/favorites')
      .send({ courseIds: [104] })
      .expect(200);

    // 4. Assignments aggregation across favorited courses & unsubmitted 404 fallback
    global.fetch = jest
      .fn()
      // First call: GET /api/v1/users/self/favorites/courses
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => [{ id: 101, name: 'CS 401', course_code: 'CS401' }],
      })
      // Second call: GET /api/v1/courses/101/assignments
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => [
          { id: 9001, course_id: 101, name: 'Final Project', points_possible: 100 },
        ],
      });

    const assignmentsRes = await agentA.get('/api/canvas/assignments').expect(200);
    expect(assignmentsRes.body).toHaveLength(1);
    expect(assignmentsRes.body[0]).toMatchObject({
      id: '9001',
      name: 'Final Project',
      course_name: 'CS 401',
      course_code: 'CS401',
    });

    // Unsubmitted assignment status (upstream 404 on /submissions/self) resolves cleanly to unsubmitted state
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      text: async () => 'Not Found',
    });

    const unsubmittedRes = await agentA
      .get('/api/canvas/assignments/101/9001/submissions')
      .expect(200);
    expect(unsubmittedRes.body).toMatchObject({
      workflow_state: 'unsubmitted',
      score: null,
      grade: null,
    });

    // 5. Upstream Canvas API failure (e.g., 401/502) surfaces standardized error status rather than crashing
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => 'Invalid access token',
    });

    const upstreamFailRes = await agentA.get('/api/canvas/favorites');
    expect([401, 502]).toContain(upstreamFailRes.status);
    expect(upstreamFailRes.body).toHaveProperty('error');
  });

  test('executes multi-step LMS file submission and transitions linked draft status only upon success', async () => {
    const { agent: agentA } = await createConnectedCanvasAgent('submit_user_a');
    const { agent: agentB } = await createConnectedCanvasAgent('submit_user_b');

    // Create a draft for User A
    const createDraftRes = await agentA
      .post('/api/draft')
      .send({
        canvasAssignmentId: '9001',
        canvasCourseId: '101',
        title: 'Final Project Draft',
        priority: 10,
      })
      .expect(201);
    const draftId = createDraftRes.body.data._id;

    // 1. Unauthenticated submission request -> 401 Unauthorized
    const unauthSubmit = await request(app)
      .post('/api/canvas/submit')
      .field('courseId', '101')
      .field('assignmentId', '9001')
      .field('draftId', draftId)
      .attach('files', Buffer.from('hello'), 'solution.py');
    expect(unauthSubmit.status).toBe(401);

    // 2. Cross-user draft ownership check: User B cannot submit User A's draft -> 401/403/404
    const crossUserSubmit = await agentB
      .post('/api/canvas/submit')
      .field('courseId', '101')
      .field('assignmentId', '9001')
      .field('draftId', draftId)
      .attach('files', Buffer.from('hello'), 'solution.py');
    expect([401, 403, 404]).toContain(crossUserSubmit.status);

    // 3. Missing required parameters or empty files list -> 400 Bad Request
    const missingFilesRes = await agentA
      .post('/api/canvas/submit')
      .field('courseId', '101')
      .field('assignmentId', '9001')
      .field('draftId', draftId);
    expect(missingFilesRes.status).toBe(400);

    const missingIdsRes = await agentA
      .post('/api/canvas/submit')
      .attach('files', Buffer.from('hello'), 'solution.py');
    expect(missingIdsRes.status).toBe(400);

    // 4. Upstream Canvas submission failure must NOT transition draft out of 'draft' status
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'Canvas upload initialization failed',
    });

    const failedSubmitRes = await agentA
      .post('/api/canvas/submit')
      .field('courseId', '101')
      .field('assignmentId', '9001')
      .field('draftId', draftId)
      .attach('files', Buffer.from('print("hi")'), 'solution.py');
    expect(failedSubmitRes.status).toBeGreaterThanOrEqual(400);

    const draftAfterFail = await agentA.get(`/api/draft/${draftId}`).expect(200);
    expect(draftAfterFail.body.status).toBe('draft');

    // 5. Successful 3-step Canvas upload & submission transitions draft status to 'submitted'
    global.fetch = jest
      .fn()
      // Step 1: Notify Canvas of file upload
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          upload_url: 'https://canvas-files.example.com/upload',
          upload_params: { key: 'abc123' },
        }),
      })
      // Step 2: Binary file upload to storage URL returning Canvas file ID
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 77777 }),
      })
      // Step 3: Finalize assignment submission with file_ids and optional comment
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 88888,
          workflow_state: 'submitted',
          submission_type: 'online_upload',
        }),
      });

    const successSubmitRes = await agentA
      .post('/api/canvas/submit')
      .field('courseId', '101')
      .field('assignmentId', '9001')
      .field('draftId', draftId)
      .field('comment', 'Ready for grading')
      .attach('files', Buffer.from('print("hi")'), 'solution.py');
    expect(successSubmitRes.status).toBe(200);
    expect(successSubmitRes.body).toMatchObject({
      success: true,
      submission: {
        id: 88888,
        workflow_state: 'submitted',
      },
    });

    // Verify linked draft lifecycle status updated to 'completed' in database
    const draftAfterSuccess = await agentA.get(`/api/draft/${draftId}`).expect(200);
    expect(draftAfterSuccess.body.status).toBe('completed');
  });
});
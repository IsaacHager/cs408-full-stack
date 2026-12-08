const request = require('supertest');
const app = require('../app');
const { connectTestDb, clearTestDb, closeTestDb } = require('./setupDb');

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

// Helper to register and authenticate a user via HttpOnly session cookie
async function createAuthenticatedAgent(username, password = 'securePassword123') {
  const agent = request.agent(app);
  await agent.post('/api/auth/signup').send({ username, password }).expect(201);
  const loginRes = await agent.post('/api/auth/login').send({ username, password }).expect(200);
  return { agent, userId: loginRes.body.id };
}

describe('Draft Lifecycle, File Storage & Hierarchical Task Management', () => {
  const baseDraftPayload = {
    canvasAssignmentId: 'assign-101',
    canvasCourseId: 'course-202',
    title: 'Lab 1 Report',
    priority: 5,
  };

  test('enforces authentication, user isolation, draft lifecycle states, and cascading deletion', async () => {
    const { agent: agentA, userId: userAId } = await createAuthenticatedAgent('draft_user_a');
    const { agent: agentB, userId: userBId } = await createAuthenticatedAgent('draft_user_b');

    // 1. Unauthenticated requests -> 401 Unauthorized
    const unauthList = await request(app).get('/api/draft');
    expect(unauthList.status).toBe(401);

    const unauthCreate = await request(app).post('/api/draft').send(baseDraftPayload);
    expect(unauthCreate.status).toBe(401);

    // 2. Reject invalid creation payloads (empty/whitespace title or non-numeric priority) -> 400 Bad Request
    const emptyTitleRes = await agentA
      .post('/api/draft')
      .send({ ...baseDraftPayload, title: '   ' });
    expect(emptyTitleRes.status).toBe(400);

    const invalidPriorityResNAN = await agentA
      .post('/api/draft')
      .send({ ...baseDraftPayload, priority: 'not-a-number' });
    expect(invalidPriorityResNAN.status).toBe(400);
    
    const invalidPriorityResNeg = await agentA
      .post('/api/draft')
      .send({ ...baseDraftPayload, priority: -1 });
    expect(invalidPriorityResNeg.status).toBe(400);

    // 3. Create valid draft -> 201 Created, defaults to 'draft' status
    const createRes = await agentA
      .post('/api/draft')
      .send(baseDraftPayload);
    expect(createRes.status).toBe(201);
    const createdDraft = createRes.body.data || createRes.body;
    expect(createdDraft).toMatchObject({
      title: 'Lab 1 Report',
      canvasAssignmentId: 'assign-101',
      canvasCourseId: 'course-202',
      status: 'draft',
      priority: 5,
    });
    const draftId = createdDraft._id;

    // 4. Cross-user isolation: User B cannot read, modify, or delete User A's draft (even with spoofed userId query)
    const crossRead = await agentB.get(`/api/draft/${draftId}?userId=${userAId}`);
    expect([401, 403, 404]).toContain(crossRead.status);

    const crossUpdate = await agentB
      .put(`/api/draft/${draftId}?userId=${userAId}`)
      .send({ title: 'Hacked Title' });
    expect([401, 403, 404]).toContain(crossUpdate.status);

    const crossDelete = await agentB.delete(`/api/draft/${draftId}?userId=${userAId}`);
    expect([401, 403, 404]).toContain(crossDelete.status);

    // User B's draft list remains empty
    const listB = await agentB.get('/api/draft').expect(200);
    expect(listB.body.data || listB.body).toHaveLength(0);

    // 5. Update metadata & lifecycle state transitions (draft -> submitted -> graded)
    const updateRes = await agentA
      .put(`/api/draft/${draftId}`)
      .send({ title: 'Lab 1 Final', priority: 10, status: 'submitted' });
    expect(updateRes.status).toBe(200);
    const updatedDraft = updateRes.body.data || updateRes.body;
    expect(updatedDraft).toMatchObject({
      title: 'Lab 1 Final',
      priority: 10,
      status: 'submitted',
    });

    const gradedRes = await agentA
      .put(`/api/draft/${draftId}`)
      .send({ status: 'graded' });
    expect(gradedRes.status).toBe(200);
    expect((gradedRes.body.data || gradedRes.body).status).toBe('graded');

    // 6. Attach a file, then delete the draft (regardless of lifecycle state) and verify cascading file cleanup
    const uploadRes = await agentA
      .post(`/api/draft/${draftId}/files`)
      .attach('file', Buffer.from('final submission content'), {
        filename: 'report.txt',
        contentType: 'text/plain',
      });
    expect(uploadRes.status).toBe(201);
    const uploadedFileId = (uploadRes.body.data || uploadRes.body).files[0].fileId;

    const deleteRes = await agentA.delete(`/api/draft/${draftId}`);
    expect(deleteRes.status).toBe(200);

    // Draft and its GridFS file must both be inaccessible after deletion
    const fetchDeletedDraft = await agentA.get(`/api/draft/${draftId}`);
    expect(fetchDeletedDraft.status).toBe(404);

    const fetchDeletedFile = await agentA.get(`/api/draft/${draftId}/files/${uploadedFileId}`);
    expect(fetchDeletedFile.status).toBe(404);
  });

  test('supports arbitrary file storage, inline preview/download, in-place updates, and storage quota enforcement', async () => {
    const { agent: agentA, userId: userAId } = await createAuthenticatedAgent('file_user_a');
    const { agent: agentB } = await createAuthenticatedAgent('file_user_b');

    const createRes = await agentA.post('/api/draft').send(baseDraftPayload).expect(201);
    const draftId = (createRes.body.data || createRes.body)._id;

    // 1. Upload arbitrary file types (Markdown text + custom binary format)
    const mdUploadRes = await agentA
      .post(`/api/draft/${draftId}/files`)
      .attach('file', Buffer.from('# Initial Heading'), {
        filename: 'notes.md',
        contentType: 'text/markdown',
      });
    expect(mdUploadRes.status).toBe(201);
    const mdFileId = (mdUploadRes.body.data || mdUploadRes.body).files[0].fileId;

    const binBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xde, 0xad, 0xbe, 0xef]);
    const binUploadRes = await agentA
      .post(`/api/draft/${draftId}/files`)
      .attach('file', binBuffer, {
        filename: 'data.custombin',
        contentType: 'application/octet-stream',
      });
    expect(binUploadRes.status).toBe(201);
    const binFileId = (binUploadRes.body.data || binUploadRes.body).files[1].fileId;

    // 2. Unauthenticated or cross-user file access must be blocked -> 401/403/404
    const unauthFileGet = await request(app).get(`/api/draft/${draftId}/files/${mdFileId}`);
    expect(unauthFileGet.status).toBe(401);

    const crossUserFileGet = await agentB.get(`/api/draft/${draftId}/files/${mdFileId}?userId=${userAId}`);
    expect([401, 403, 404]).toContain(crossUserFileGet.status);

    // 3. Inline preview & attachment download return exact contents and headers
    const previewRes = await agentA.get(`/api/draft/${draftId}/files/${mdFileId}`).expect(200);
    expect(previewRes.text).toBe('# Initial Heading');
    expect(previewRes.headers['content-disposition']).toContain('inline');

    const downloadRes = await agentA.get(`/api/draft/${draftId}/files/${binFileId}/download`).expect(200);
    expect(downloadRes.headers['content-disposition']).toContain('attachment');
    expect(Buffer.compare(Buffer.from(downloadRes.body), binBuffer)).toBe(0);

    // 4. In-place file update preserves fileId and updates content
    const updateFileRes = await agentA
      .put(`/api/draft/${draftId}/files/${mdFileId}`)
      .attach('file', Buffer.from('# Updated Heading'), {
        filename: 'notes.md',
        contentType: 'text/markdown',
      });
    expect(updateFileRes.status).toBe(200);

    const updatedPreviewRes = await agentA.get(`/api/draft/${draftId}/files/${mdFileId}`).expect(200);
    expect(updatedPreviewRes.text).toBe('# Updated Heading');

    // 5. Storage quota enforcement: oversized upload is rejected (413/400) without corrupting existing files
    const oversizedBuffer = Buffer.alloc(60 * 1024 * 1024, 'x'); // 60 MB payload exceeding quota
    const quotaExceedRes = await agentA
      .post(`/api/draft/${draftId}/files`)
      .attach('file', oversizedBuffer, {
        filename: 'huge-archive.zip',
        contentType: 'application/zip',
      });
    expect([400, 413]).toContain(quotaExceedRes.status);

    // Existing files remain intact and count unchanged
    const draftAfterQuotaFail = await agentA.get(`/api/draft/${draftId}`).expect(200);
    expect(draftAfterQuotaFail.body.files).toHaveLength(2);

    // 6. Delete individual file cleanly
    const deleteFileRes = await agentA.delete(`/api/draft/${draftId}/files/${binFileId}`);
    expect(deleteFileRes.status).toBe(200);

    const deletedFileGet = await agentA.get(`/api/draft/${draftId}/files/${binFileId}`);
    expect(deletedFileGet.status).toBe(404);
  });

  test('manages hierarchical tasks, validation, recursive subtask deletion, and automated prioritization', async () => {
    const { agent } = await createAuthenticatedAgent('task_user');

    const draft1Res = await agent
      .post('/api/draft')
      .send({ ...baseDraftPayload, title: 'Draft One', priority: 1 })
      .expect(201);
    const draft1Id = (draft1Res.body.data || draft1Res.body)._id;

    // 1. Task creation validation (requires non-empty task description, valid numeric timeMinutes/priority) -> 400
    const emptyTaskRes = await agent
      .post(`/api/draft/${draft1Id}/todos`)
      .send({ task: '   ', timeMinutes: 30, priority: 2 });
    expect(emptyTaskRes.status).toBe(400);

    const invalidTimeRes = await agent
      .post(`/api/draft/${draft1Id}/todos`)
      .send({ task: 'Valid Task', timeMinutes: -10, priority: 2 });
    expect(invalidTimeRes.status).toBe(400);

    // 2. Create parent task, child subtask, and grandchild subtask
    const parentRes = await agent
      .post(`/api/draft/${draft1Id}/todos`)
      .send({ task: 'Parent Task', timeMinutes: 60, priority: 5 })
      .expect(201);
    const parentTaskId = (parentRes.body.data || parentRes.body).todos[0]._id;

    const childRes = await agent
      .post(`/api/draft/${draft1Id}/todos`)
      .send({ task: 'Child Subtask', parentId: parentTaskId, timeMinutes: 30, priority: 3 })
      .expect(201);
    const childTaskId = (childRes.body.data || childRes.body).todos[1]._id;

    const grandchildRes = await agent
      .post(`/api/draft/${draft1Id}/todos`)
      .send({ task: 'Grandchild Subtask', parentId: childTaskId, timeMinutes: 15, priority: 1 })
      .expect(201);
    expect((grandchildRes.body.data || grandchildRes.body).todos).toHaveLength(3);

    // 3. Edit task description, completion status, and priority
    const editRes = await agent
      .put(`/api/draft/${draft1Id}/todos/${childTaskId}`)
      .send({ task: 'Updated Child Subtask', isCompleted: true, priority: 8 })
      .expect(200);
    const updatedChild = (editRes.body.data || editRes.body).todos.find((t) => t._id === childTaskId);
    expect(updatedChild).toMatchObject({
      task: 'Updated Child Subtask',
      isCompleted: true,
      priority: 8,
    });

    // 4. Automated prioritization (e.g., shortest-first + move completed tasks to bottom)
    const autoPrioRes = await agent
      .post(`/api/draft/${draft1Id}/todos/auto-prioritize`)
      .send({ strategy: 'shortest_first', moveCompletedToBottom: true });
    expect(autoPrioRes.status).toBe(200);

    // 5. Recursive deletion: deleting Parent Task must delete Child and Grandchild subtasks too
    const deleteParentRes = await agent
      .delete(`/api/draft/${draft1Id}/todos/${parentTaskId}`)
      .expect(200);
    const remainingTodos = (deleteParentRes.body.data || deleteParentRes.body).todos;
    expect(remainingTodos).toHaveLength(0);
  });
});
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const multer = require('multer');
const fs = require('fs/promises');
const path = require('path');
const Draft = require('../drafts/draft');
const {
    makeAPIGetRequest,
    makeAPIPostRequest,
    makeAPIDeleteRequest,
    getCanvasDomain,
    uploadFileToCanvas,
    CanvasAPIError,
    CanvasNotConnectedError,
    CanvasNetworkError,
} = require('../../utils/canvasAPIInterface');
const { ValidationError, UserNotFoundError, UnauthorizedError } = require('../../utils/authentication');
const { encryptToken } = require('../../utils/encryption');

const upload = multer({ storage: multer.memoryStorage() });

function handleCanvasProxyError(res, error, fallbackMessage) {
    if (error instanceof UnauthorizedError) {
        return res.status(401).json({ error: 'Unauthorized: Invalid session.' });
    }
    if (error instanceof UserNotFoundError) {
        return res.status(404).json({ error: error.message });
    }
    if (error instanceof CanvasNotConnectedError || error instanceof ValidationError) {
        return res.status(400).json({ error: error.message });
    }
    if (error.name === 'TimeoutError') {
        return res.status(504).json({ error: 'Canvas server connection timed out.' });
    }
    if (error instanceof CanvasNetworkError) {
        return res.status(502).json({ error: error.message });
    }
    if (error instanceof CanvasAPIError) {
        if (error.status === 401) {
            return res.status(401).json({ error: 'Canvas token is invalid or expired.' });
        }
        return res.status(502).json({ error: `Upstream Canvas API error (${error.status}).` });
    }
    return res.status(500).json({ error: fallbackMessage });
}

router.get('/domain', async (req, res) => {
    const userId = req.cookies?.userId;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const baseUrl = await getCanvasDomain(userId);
        return res.json({ canvasDomain: baseUrl });
    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when retrieving canvas domain.');
    }
});

router.get('/favorites', async (req, res) => {
    const userId = req.cookies?.userId;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const courses = await makeAPIGetRequest(userId, '/api/v1/users/self/favorites/courses?include[]=course_image');
        return res.json(courses);
    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when retrieving canvas favorites.');
    }
});

router.post('/favorites', async (req, res) => {
    const userId = req.cookies?.userId;
    const { courseIds } = req.body;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        if (!courseIds || !Array.isArray(courseIds)) {
            return res.status(400).json({ error: 'Missing courseIds array.' });
        }

        const favoritePromises = courseIds.map(courseId =>
            makeAPIPostRequest(userId, `/api/v1/users/self/favorites/courses/${courseId}`, null)
        );

        await Promise.all(favoritePromises);
        return res.status(200).json({ message: `Successfully favorited ${courseIds.length} courses.` });

    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when favoriting canvas courses.');
    }
});

router.delete('/favorites', async (req, res) => {
    const userId = req.cookies?.userId;
    const { courseIds } = req.body;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        if (!courseIds || !Array.isArray(courseIds)) {
            return res.status(400).json({ error: 'Missing courseIds array.' });
        }

        const unfavoritePromises = courseIds.map(courseId =>
            makeAPIDeleteRequest(userId, `/api/v1/users/self/favorites/courses/${courseId}`, null)
        );

        await Promise.all(unfavoritePromises);
        return res.status(200).json({ message: `Successfully unfavorited ${courseIds.length} courses.` });

    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when unfavoriting canvas courses.');
    }
});

router.get('/courses', async (req, res) => {
    const userId = req.cookies?.userId;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const courses = await makeAPIGetRequest(userId, '/api/v1/courses?include[]=term');

        const accessibleCourses = courses.filter(course => {
            if (course.access_restricted_by_date === true) return false;

            if (course.workflow_state === 'completed') return false;

            if (course.enrollments && Array.isArray(course.enrollments)) {
                const hasConcludedEnrollment = course.enrollments.some(
                    enrollment => enrollment.enrollment_state === 'completed'
                );
                if (hasConcludedEnrollment) return false;
            }

            if (course.restrict_enrollments_to_course_dates === true && course.end_at) {
                const endDate = new Date(course.end_at);
                const now = new Date();

                if (now > endDate) {
                    return false;
                }
            }

            return true;
        }
        );

        return res.json(accessibleCourses);
    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when retrieving canvas course data.');
    }
});

router.get('/assignments', async (req, res) => {
    const userId = req.cookies?.userId;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const courses = await makeAPIGetRequest(userId, '/api/v1/users/self/favorites/courses');

        const courseLookup = {};
        courses.forEach(c => {
            courseLookup[c.id] = {
                name: c.name,
                code: c.course_code,
            }
        });

        const assignmentsPromises = courses.map(course =>
            makeAPIGetRequest(userId, `/api/v1/courses/${course.id}/assignments?exclude_response_fields[]=description&include[]=submission`)
        );

        const assignmentsArrays = await Promise.all(assignmentsPromises);

        const flatAssignments = assignmentsArrays.flat();

        const cleanData = flatAssignments.map((item, index) => {
            const realId = item.id || item.assignment?.id;

            return {
                ...item,
                id: realId ? String(realId) : `fallback-row-id-${index}`,

                course_name: courseLookup[item.course_id].name || 'Unknown Class',
                course_code: courseLookup[item.course_id].code
            };
        });

        return res.json(cleanData);
    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when retrieving canvas assignments.');
    }
});

router.get('/assignments/:courseId/:assignmentId', async (req, res) => {
    const userId = req.cookies?.userId;
    const { courseId, assignmentId } = req.params;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const assignmentData = await makeAPIGetRequest(userId, `/api/v1/courses/${courseId}/assignments/${assignmentId}`);

        const course = await makeAPIGetRequest(userId, `/api/v1/courses/${courseId}`);

        const assignment = {
            ...assignmentData,
            id: assignmentId,

            course_name: course.name || 'Unknown Class',
            course_code: course.course_code
        };

        return res.json(assignment);
    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when retrieving canvas assignment data.');
    }
});


router.get('/assignments/:courseId/:assignmentId/submissions', async (req, res) => {
    const userId = req.cookies?.userId;
    const { courseId, assignmentId } = req.params;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const submissionData = await makeAPIGetRequest(userId, `/api/v1/courses/${courseId}/assignments/${assignmentId}/submissions/self`);

        const course = await makeAPIGetRequest(userId, `/api/v1/courses/${courseId}`);

        const submission = {
            ...submissionData,

            course_name: course.name || 'Unknown Class',
            course_code: course.course_code
        };

        return res.json(submission);
    } catch (error) {
        // TODO make this handled in the function
        if (error instanceof CanvasAPIError && error.status === 404) {
            return res.json({
                workflow_state: 'unsubmitted',
                score: null,
                grade: null,
                submission_comments: []
            });
        }
        return handleCanvasProxyError(res, error, 'Error when retrieving canvas submission data.');
    }
});

router.post('/connect', async (req, res) => {
    const userId = req.cookies?.userId;
    const { canvasDomain, canvasToken } = req.body;

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        if (!canvasDomain || !canvasToken) {
            throw new CanvasNotConnectedError('Canvas Token is not connected.');
        }

        const cleanDomain = canvasDomain
            .replace(/^https?:\/\//, '')
            .replace(/\/.*$/, '')
            .trim();

        const canvasTestUrl = `https://${cleanDomain}/api/v1/users/self`;
        const canvasRes = await fetch(canvasTestUrl, {
            headers: { Authorization: `Bearer ${canvasToken.trim()}` },
            signal: AbortSignal.timeout(5000),
        });

        if (canvasRes.status === 401) {
            return res.status(401).json({ error: 'Canvas token is invalid or expired.' });
        }

        if (!canvasRes.ok) {
            return res.status(canvasRes.status).json({
                error: `Canvas server returned status ${canvasRes.status}. Check your Canvas domain.`
            });
        }

        const canvasData = await canvasRes.json();

        if (!canvasData || !canvasData.id) {
            return res.status(400).json({ error: 'Invalid response format received from Canvas.' });
        }

        const encryptedToken = encryptToken(canvasToken.trim());

        const db = mongoose.connection.db;
        const result = await db.collection('users').updateOne(
            { userId },
            {
                $set: {
                    canvasDomain: cleanDomain,
                    canvasToken: encryptedToken,
                    hasCanvasToken: true,
                    canvasUserId: canvasData.id,
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({ error: 'User record not found.' });
        }

        return res.json({
            success: true,
            message: 'Canvas token connected successfully.',
            canvasUser: {
                id: canvasData.id,
                name: canvasData.name,
            },
        });
    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when connecting to canvas.');
    }
});

router.post('/submit', upload.array('files'), async (req, res) => {
    const userId = req.cookies?.userId;
    const { courseId, assignmentId, comment, draftId } = req.body;
    const files = req.files || [];

    try {
        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        if (!courseId || !assignmentId) {
            throw new ValidationError('Missing course ID or assignment ID.');
        }

        if (files.length === 0) {
            throw new ValidationError('At least one file is required to submit.');
        }

        let linkedDraft;
        if (draftId) {
            if (!mongoose.Types.ObjectId.isValid(draftId)) {
                throw new ValidationError('Invalid draftId.');
            }
            linkedDraft = await Draft.findOne({ _id: draftId, userId });
            if (!linkedDraft) {
                throw new UserNotFoundError('Draft not found.');
            }
        }

        const canvasFileIds = await Promise.all(
            files.map((file) =>
                uploadFileToCanvas(userId, courseId, assignmentId, {
                    buffer: file.buffer,
                    fileName: file.originalname,
                    contentType: file.mimetype,
                })
            )
        );

        const submissionPayload = {
            submission: {
                submission_type: 'online_upload',
                file_ids: canvasFileIds,
            },
            ...(comment ? { comment: { text_comment: comment } } : {}),
        };

        const submissionResponse = await makeAPIPostRequest(
            userId,
            `/api/v1/courses/${courseId}/assignments/${assignmentId}/submissions`,
            submissionPayload
        );

        if (linkedDraft) {
            linkedDraft.status = 'completed';
            await linkedDraft.save();
        }

        return res.json({ success: true, submission: submissionResponse });
    } catch (error) {
        return handleCanvasProxyError(res, error, 'Error when submissiong to canvas.');
    }
});

module.exports = router;

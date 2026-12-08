const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const multer = require('multer');
const fs = require('fs/promises');
const path = require('path');
const { makeAPIGetRequest, makeAPIPostRequest, makeAPIDeleteRequest, getCanvasDomain, uploadFileToCanvas, } = require('../../utils/canvasAPIInterface');
const { encryptToken } = require('../../utils/encryption');

const upload = multer({ storage: multer.memoryStorage() });

router.get('/domain', async (req, res) => {
    const { userId } = req.query;

    try {
        const canvasDomain = await getCanvasDomain(userId);
        return res.json({ canvasDomain: canvasDomain });
    } catch (error) {
        console.error('Error when retrieving canvas domain:', error.message);
        return res.status(500).json({ error: 'Error when retrieving canvas domain.' });
    }
});

router.get('/favorites', async (req, res) => {
    const { userId } = req.query;

    if (!userId) {
        return res.status(400).json({ error: 'Missing userId parameter.' });
    }

    try {
        const courses = await makeAPIGetRequest(userId, '/api/v1/users/self/favorites/courses?include[]=course_image');
        return res.json(courses);
    } catch (error) {
        console.error('Error in /api/courses: ', error);
        res.status(500).json({ error: 'Failed to load course data.' });
    }
});

router.post('/favorites', async (req, res) => {
    const { userId, courseIds } = req.body;

    if (!userId || !courseIds || !Array.isArray(courseIds)) {
        return res.status(400).json({ error: 'Missing userId or courseIds array.' });
    }

    try {
        const favoritePromises = courseIds.map(courseId =>
            makeAPIPostRequest(userId, `/api/v1/users/self/favorites/courses/${courseId}`, null)
        );

        await Promise.all(favoritePromises);
        return res.status(200).json({ message: `Successfully favorited ${courseIds.length} courses.` });

    } catch (error) {
        console.error('Error batch favoriting Canvas courses:', error.message);
        return res.status(500).json({ error: 'Failed to complete batch favorite operation.' });
    }
});

router.delete('/favorites', async (req, res) => {
    const { userId, courseIds } = req.body;

    if (!userId || !courseIds || !Array.isArray(courseIds)) {
        return res.status(400).json({ error: 'Missing userId or courseIds array.' });
    }

    try {
        const unfavoritePromises = courseIds.map(courseId =>
            makeAPIDeleteRequest(userId, `/api/v1/users/self/favorites/courses/${courseId}`, null)
        );

        await Promise.all(unfavoritePromises);
        return res.status(200).json({ message: `Successfully unfavorited ${courseIds.length} courses.` });

    } catch (error) {
        console.error('Error batch unfavoriting Canvas courses:', error.message);
        return res.status(500).json({ error: 'Failed to complete batch unfavorite operation.' });
    }
});

router.get('/courses', async (req, res) => {
    const { userId } = req.query;

    if (!userId) {
        return res.status(400).json({ error: 'Missing userId parameter.' });
    }

    try {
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
        console.error('Error in /api/canvas/courses: ', error);
        res.status(500).json({ error: 'Failed to load course data.' });
    }
});

router.get('/assignments', async (req, res) => {
    const { userId } = req.query;

    if (!userId) {
        return res.status(400).json({ error: 'Missing userId parameter.' });
    }

    try {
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
        console.error('Error in /api/assignments: ', error);
        res.status(500).json({ error: 'Failed to load assignment data.' });
    }
});

router.get('/assignments/:courseId/:assignmentId', async (req, res) => {
    const { userId } = req.query;
    const { courseId, assignmentId } = req.params;

    if (!userId) {
        return res.status(400).json({ error: 'Missing userId parameter.' });
    }

    try {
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
        console.error('Error in /api/assignments: ', error);
        res.status(500).json({ error: 'Failed to load assignment data.' });
    }
});


router.get('/assignments/:courseId/:assignmentId/submissions', async (req, res) => {
    const { userId } = req.query;
    const { courseId, assignmentId } = req.params;

    if (!userId) {
        return res.status(400).json({ error: 'Missing userId parameter.' });
    }

    try {
        const submissionData = await makeAPIGetRequest(userId, `/api/v1/courses/${courseId}/assignments/${assignmentId}/submissions/self`);

        const course = await makeAPIGetRequest(userId, `/api/v1/courses/${courseId}`);

        const submission = {
            ...submissionData,

            course_name: course.name || 'Unknown Class',
            course_code: course.course_code
        };

        return res.json(submission);
    } catch (error) {
        if (error.message?.includes('404')) {
            return res.json({ 
                workflow_state: 'unsubmitted', 
                score: null, 
                grade: null,
                submission_comments: [] 
            });
        }

        console.error('Error in /api/assignments/submission: ', error);
        res.status(500).json({ error: 'Failed to load submission data.' });
    }
});

router.post('/connect', async (req, res) => {
    const sessionUserId = req.cookies?.userId;
    if (!sessionUserId) {
        return res.status(401).json({ error: 'Unauthorized: Active session required.' });
    }

    const userId = req.body.userId || sessionUserId;
    if (userId !== sessionUserId) {
        return res.status(401).json({ error: 'Unauthorized: Session user mismatch.' });
    }

    const { canvasDomain, canvasToken } = req.body;

    if (!userId || !canvasDomain || !canvasToken) {
        return res.status(400).json({ error: `Missing required parameters. userId: ${userId}, canvasDomain: ${canvasDomain}, canvasToken: ${canvasToken}` });
    }

    const cleanDomain = canvasDomain
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '')
        .trim();

    try {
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
        if (error.name === 'TimeoutError') {
            return res.status(504).json({ error: 'Canvas server connection timed out.' });
        }
        console.error('Canvas connection error:', error.message);
        return res.status(500).json({ error: 'Failed to verify or connect Canvas token.' });
    }
});

router.post('/submit', upload.array('files'), async (req, res) => {
    const { userId, courseId, assignmentId, comment } = req.body;
    const files = req.files || [];

    if (!userId || !courseId || !assignmentId) {
        return res.status(400).json({ error: 'Missing required parameters.' });
    }

    if (files.length === 0) {
        return res.status(400).json({ error: 'At least one file is required to submit.' });
    }

    try {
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

        return res.json({ success: true, submission: submissionResponse });
    } catch (error) {
        console.error('Error in /api/canvas/submit: ', error);
        return res.status(500).json({ error: error.message || 'Failed to submit assignment.' });
    }
});

module.exports = router;

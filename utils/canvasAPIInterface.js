const mongoose = require('mongoose');
const { decryptToken } = require('./encryption');

async function getUserCanvasCredentials(contextUserId) {
    if (!contextUserId) {
        throw new Error('Missing user ID');
    }
    const db = mongoose.connection.db;
    const userInDb = await db.collection('users').findOne({ userId: contextUserId });

    if (!userInDb) {
        throw new Error('User not in database');
    }
    if (!userInDb.canvasToken) {
        throw new Error('Canvas Token not connected');
    }

    const baseUrl = userInDb.canvasDomain.startsWith('https://')
        ? userInDb.canvasDomain
        : `https://${userInDb.canvasDomain}`;

    return {
        baseUrl,
        canvasToken: decryptToken(userInDb.canvasToken),
    };
}

async function getCanvasDomain(contextUserId) {
    const { baseUrl } = await getUserCanvasCredentials(contextUserId);
    return baseUrl;
}

async function makeAPIGetRequest(contextUserId, endpoint) {
    if (!contextUserId || !endpoint) {
        throw new Error('Missing parameter');
    }

    const { baseUrl, canvasToken } = await getUserCanvasCredentials(contextUserId);
    let url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint}`;
    let accumulatedResults = [];

    while (url) {
        let response;
        try {
            response = await fetch(url, {
                headers: { Authorization: `Bearer ${canvasToken}` },
            });
        } catch (networkError) {
            throw new Error('Network Error: Cannot connect to Canvas API server.');
        }

        if (!response.ok) {
            const errorBody = await response.text();
            console.error(`Canvas API Error ${response.status} on ${url}:`, errorBody);
            throw new Error(`Canvas API Error ${response.status}`);
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            return data;
        }

        accumulatedResults.push(...data);

        const linkHeader = response.headers.get('link');
        url = null;

        if (linkHeader) {
            const links = linkHeader.split(',');
            for (const link of links) {
                const match = link.match(/<([^>]+)>;\s*rel="([^"]+)"/);
                if (match && match[2] === 'next') {
                    url = match[1];
                    break;
                }
            }
        }
    }

    return accumulatedResults;
}

async function makeAPIPostRequest(contextUserId, endpoint, req) {
    if (!contextUserId || !endpoint) {
        throw new Error('Missing parameter');
    }

    const { baseUrl, canvasToken } = await getUserCanvasCredentials(contextUserId);
    const url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint}`;

    let response;
    try {
        response = await fetch(url, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${canvasToken}`,
                'Content-Type': 'application/json',
            },
            body: req ? JSON.stringify(req) : null,
        });
    } catch (networkError) {
        throw new Error('Network Error: Cannot connect to Canvas API server.');
    }

    if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Canvas API Error ${response.status}: ${errorBody}`);
    }

    return await response.json();
}

async function makeAPIDeleteRequest(contextUserId, endpoint, req) {
    if (!contextUserId || !endpoint) {
        throw new Error('Missing parameter');
    }

    const { baseUrl, canvasToken } = await getUserCanvasCredentials(contextUserId);
    const url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint}`;

    let response;
    try {
        response = await fetch(url, {
            method: 'DELETE',
            headers: {
                Authorization: `Bearer ${canvasToken}`,
                'Content-Type': 'application/json',
            },
            body: req ? JSON.stringify(req) : null,
        });
    } catch (networkError) {
        throw new Error('Network Error: Cannot connect to Canvas API server.');
    }

    if (!response.ok) {
        throw new Error(`Canvas API Error ${response.status}`);
    }

    const textData = await response.text();
    return textData ? JSON.parse(textData) : { success: true };
}

async function uploadFileToCanvas(contextUserId, courseId, assignmentId, { buffer, fileName, contentType }) {
    const { baseUrl, canvasToken } = await getUserCanvasCredentials(contextUserId);

    const notifyUrl = `${baseUrl}/api/v1/courses/${courseId}/assignments/${assignmentId}/submissions/self/files`;
    const notifyRes = await fetch(notifyUrl, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${canvasToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            name: fileName,
            size: buffer.length,
            content_type: contentType || 'application/octet-stream',
        }),
    });

    if (!notifyRes.ok) {
        const errText = await notifyRes.text();
        throw new Error(`Canvas upload init failed (${notifyRes.status}): ${errText}`);
    }

    const { upload_url, upload_params } = await notifyRes.json();

    const formData = new FormData();
    if (upload_params && typeof upload_params === 'object') {
        for (const [key, value] of Object.entries(upload_params)) {
            formData.append(key, value);
        }
    }
    const blob = new Blob([buffer], { type: contentType || 'application/octet-stream' });
    formData.append('file', blob, fileName);

    const uploadRes = await fetch(upload_url, {
        method: 'POST',
        body: formData,
    });

    if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        throw new Error(`Canvas binary upload failed (${uploadRes.status}): ${errText}`);
    }

    const uploadedFile = await uploadRes.json();
    if (!uploadedFile?.id) {
        throw new Error('Canvas upload succeeded but returned no file ID.');
    }

    return uploadedFile.id;
}

module.exports = {
    makeAPIGetRequest,
    makeAPIPostRequest,
    makeAPIDeleteRequest,
    getCanvasDomain,
    uploadFileToCanvas,
};
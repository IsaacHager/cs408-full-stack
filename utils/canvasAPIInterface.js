const { decryptToken } = require('./encryption');
const { ValidationError, findUserById } = require('./authentication');

class CanvasAPIError extends Error {
    constructor(status, message, body = '') {
        super(message || `Canvas API Error ${status}`);
        this.name = 'CanvasAPIError';
        this.status = status;
        this.body = body;
    }
}

class CanvasNotConnectedError extends Error {
    constructor(message = 'Canvas account is not connected.') {
        super(message);
        this.name = 'CanvasNotConnectedError';
    }
}

class CanvasNetworkError extends Error {
    constructor(message = 'Network Error: Cannot connect to Canvas API server.') {
        super(message);
        this.name = 'CanvasNetworkError';
    }
}

async function getCanvasDomain(contextUserId) {
    const { baseUrl } = await getUserCanvasCredentials(contextUserId);
    return baseUrl;
}

async function getUserCanvasCredentials(contextUserId) {
    const userInDb = await findUserById(contextUserId);

    if (!userInDb.canvasToken) {
        throw new CanvasNotConnectedError('Canvas Token not connected');
    }

    const baseUrl = userInDb.canvasDomain.startsWith('https://')
        ? userInDb.canvasDomain
        : `https://${userInDb.canvasDomain}`;

    return {
        baseUrl,
        canvasToken: decryptToken(userInDb.canvasToken),
    };
}

async function makeAPIGetRequest(contextUserId, endpoint) {
    if (!contextUserId || !endpoint) {
        throw new ValidationError('Missing parameter');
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
            throw new CanvasNetworkError('Cannot connect to Canvas API server.');
        }

        if (!response.ok) {
            const errorBody = await response.text();
            console.error(`Canvas API Error ${response.status} on ${url}:`, errorBody);
            throw new CanvasAPIError(response.status, undefined, errorBody);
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
        throw new ValidationError('Missing parameter');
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
        throw new CanvasNetworkError('Cannot connect to Canvas API server.');
    }

    if (!response.ok) {
        const errorBody = await response.text();
        throw new CanvasAPIError(response.status, undefined, errorBody);
    }

    return await response.json();
}

async function makeAPIDeleteRequest(contextUserId, endpoint, req) {
    if (!contextUserId || !endpoint) {
        throw new ValidationError('Missing parameter');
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
        throw new CanvasNetworkError('Cannot connect to Canvas API server.');
    }

    if (!response.ok) {
        const errorBody = await response.text();
        throw new CanvasAPIError(response.status, undefined, errorBody);
    }

    const textData = await response.text();
    return textData ? JSON.parse(textData) : { success: true };
}

async function uploadFileToCanvas(contextUserId, courseId, assignmentId, { buffer, fileName, contentType }) {
    const { baseUrl, canvasToken } = await getUserCanvasCredentials(contextUserId);

    const notifyUrl = `${baseUrl}/api/v1/courses/${courseId}/assignments/${assignmentId}/submissions/self/files`;
    let notifyRes;
    try {
        notifyRes = await fetch(notifyUrl, {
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
    } catch (networkError) {
        throw new CanvasNetworkError('Cannot connect to Canvas API server.');
    }

    if (!notifyRes.ok) {
        const errText = await notifyRes.text();
        throw new CanvasAPIError(notifyRes.status, `Failed to upload file ${fileName} on notify.`, errText);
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

    let uploadRes;
    try {
        uploadRes = await fetch(upload_url, {
            method: 'POST',
            body: formData,
        });
    } catch (networkError) {
        throw new CanvasNetworkError('Cannot connect to Canvas API server.');
    }

    if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        throw new CanvasAPIError(uploadRes.status, `Failed to upload file ${fileName} on binary upload.`, errText);
    }

    const uploadedFile = await uploadRes.json();
    if (!uploadedFile?.id) {
        throw new CanvasAPIError(502, `File upload for ${fileName} returned no file ID.`);
    }

    return uploadedFile.id;
}

module.exports = {
    CanvasAPIError,
    CanvasNotConnectedError,
    CanvasNetworkError,
    makeAPIGetRequest,
    makeAPIPostRequest,
    makeAPIDeleteRequest,
    getCanvasDomain,
    uploadFileToCanvas,
};
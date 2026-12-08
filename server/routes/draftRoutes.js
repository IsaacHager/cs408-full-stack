const express = require('express');
const router = express.Router();
const Draft = require('../drafts/draft')
const mongoose = require('mongoose');
const draftController = require('../drafts/draftController');
const upload = require('../drafts/fileUploadMiddleware');
const { ValidationError, UserNotFoundError, UnauthorizedError } = require('../../utils/authentication');

router.get('/', async (req, res) => {
    try {
        const userId = req.cookies?.userId;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const drafts = (await Draft.find({ userId }));

        return res.status(200).json({
            count: drafts.length,
            data: drafts
        });

    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});

router.post('/', async (req, res) => {
    try {
        const userId = req.cookies?.userId;
        const { canvasAssignmentId, canvasCourseId, title, priority, status } = req.body;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        if (title !== undefined && (typeof title !== 'string' || !title.trim())) {
            throw new ValidationError('Draft title cannot be empty.');
        }

        if (priority !== undefined && (typeof priority !== 'number' || priority < 0)) {
            throw new ValidationError('Priority must be a positive number.');
        }

        if (status !== undefined && (typeof status !== 'string' || (status !== 'draft' && status !== 'completed' && status !== 'graded'))) {
            throw new ValidationError('Unrecognized status.');
        }

        const draft = await Draft.create({
            userId,
            canvasAssignmentId,
            canvasCourseId,
            title: title || `New Draft ${canvasAssignmentId}`,
            todos: [],
            files: [],
            priority: priority !== undefined ? Number(priority) : 0,
            status: status !== undefined ? status : 'draft',
        });

        return res.status(201).json({
            data: draft
        });

    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        } else if (error instanceof ValidationError) {
            return res.status(400).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});


router.get('/:draftId', async (req, res) => {
    try {
        const userId = req.cookies?.userId;
        const { draftId } = req.params;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const draft = (await Draft.findOne({ _id: draftId, userId }));

        if (!draft) {
            return res.status(404).json({ error: 'Draft not found' });
        }

        return res.status(200).json(draft);

    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});

router.put('/:draftId', async (req, res) => {
    try {
        const userId = req.cookies?.userId;
        const { draftId } = req.params;
        const { title, assignment, priority, status } = req.body;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const updateFields = {};

        if (title !== undefined && title !== null && (typeof title === 'string' && title.trim())) {
            updateFields.title = title;
        }

        if (assignment !== undefined && assignment !== null) {
            updateFields.canvasAssignmentId = assignment;
        }

        if (priority !== undefined && priority !== null && (typeof priority === 'number' && priority >= 0)) {
            updateFields.priority = priority;
        }

        if (status !== undefined && status !== null) {
            updateFields.status = status;
        }

        if (Object.keys(updateFields).length === 0) {
            return res.status(400).json({ error: 'No valid fields provided for update' });
        }

        const draft = await Draft.findOneAndUpdate(
            { _id: draftId, userId },
            { $set: updateFields },
            { new: true, runValidators: true }
        );

        if (!draft) {
            return res.status(404).json({ error: 'Draft not found' });
        }

        return res.status(200).json({ success: true, data: draft });
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});


router.delete('/:draftId', async (req, res) => {
    try {
        const userId = req.cookies?.userId;
        const { draftId } = req.params;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const draft = (await Draft.findOne({ _id: draftId, userId }));

        if (!draft) {
            return res.status(404).json({ error: 'Draft not found' });
        }

        if (draft.files && draft.files.length > 0 && global.gfsBucket) {
            for (const file of draft.files) {
                if (file.fileId) {
                    try {
                        await global.gfsBucket.delete(new mongoose.Types.ObjectId(file.fileId));
                    } catch (fileErr) {
                        console.error(`Failed to delete GridFS file ${file.fileId}:`, fileErr);
                    }
                }
            }
        }

        await Draft.findOneAndDelete({ _id: draftId, userId });

        return res.status(200).json({ message: 'Draft deleted successfully' });

    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }

});

router.get('/:draftId/todos', async (req, res) => {
    try {
        const userId = req.cookies?.userId;
        const { draftId } = req.params;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const draft = (await Draft.findOne({ _id: draftId, userId }));

        if (!draft) {
            return res.status(404).json({ error: 'Draft not found' });
        }

        const todos = draft.todos;

        return res.status(200).json(todos);

    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});

router.post('/:draftId/todos', async (req, res) => {
    try {
        const userId = req.cookies?.userId;
        const { draftId } = req.params;
        const { task, parentId, timeMinutes, priority } = req.body;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        if (!task || (typeof task !== 'string' || !task.trim())) {
            return res.status(400).json({ error: 'Missing required parameters' });
        }

        if (timeMinutes !== undefined && (typeof timeMinutes !== 'number' || timeMinutes < 0)) {
            throw new ValidationError('Priority must be a positive number.');
        }

        if (priority !== undefined && (typeof priority !== 'number' || priority < 0)) {
            throw new ValidationError('Priority must be a positive number.');
        }

        const draft = await Draft.findOneAndUpdate(
            { _id: draftId, userId },
            {
                $push: {
                    todos: {
                        task,
                        parentId,
                        timeMinutes: Number(timeMinutes) || 0,
                        priority: Number(priority) || 0
                    }
                },
            },
            { new: true, runValidators: true }
        );

        if (!draft) {
            return res.status(404).json({ error: 'Draft not found' });
        }

        return res.status(201).json({ success: true, data: draft });
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        } else if (error instanceof ValidationError) {
            return res.status(400).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});

router.put('/:draftId/todos/:taskId', async (req, res) => {
    try {
        const userId = req.cookies?.userId;
        const { draftId, taskId } = req.params;
        const { task, parentId, timeMinutes, isCompleted, priority } = req.body;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const draft = await Draft.findOne({ _id: draftId, userId });
        if (!draft) {
            return res.status(404).json({ error: 'Draft not found' });
        }

        const todo = draft.todos.id(taskId);
        if (!todo) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (task !== undefined && task !== null && (typeof task === 'string' && task.trim())) todo.task = task;
        if (parentId !== undefined && parentId !== null) todo.parentId = parentId;
        if (timeMinutes !== undefined && timeMinutes !== null && typeof timeMinutes === 'number' && timeMinutes >= 0) todo.timeMinutes = Number(timeMinutes) || 0;
        if (isCompleted !== undefined && isCompleted !== null) todo.isCompleted = isCompleted;
        if (priority !== undefined && priority !== null && typeof priority === 'number' && priority >= 0) todo.priority = Number(priority) || 0;
        await draft.save();

        return res.status(200).json({ data: draft });
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});

router.delete('/:draftId/todos/:taskId', async (req, res) => {
    try {
        const userId = req.cookies?.userId;
        const { draftId, taskId } = req.params;

        if (!userId) {
            throw new UnauthorizedError('Unauthorized: Invalid session.');
        }

        const draft = await Draft.findOne({ _id: draftId, userId });
        if (!draft) {
            return res.status(404).json({ error: 'Draft not found' });
        }

        const targetTodo = draft.todos.id(taskId);
        if (!targetTodo) {
            return res.status(404).json({ error: 'Task not found' });
        }

        const idsToRemove = new Set([String(targetTodo._id)]);
        let added = true;
        while (added) {
            added = false;
            for (const item of draft.todos) {
                if (
                    item.parentId &&
                    idsToRemove.has(String(item.parentId)) &&
                    !idsToRemove.has(String(item._id))
                ) {
                    idsToRemove.add(String(item._id));
                    added = true;
                }
            }
        }

        draft.todos = draft.todos.filter((item) => !idsToRemove.has(String(item._id)));
        await draft.save();

        return res.status(200).json({ data: draft });
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return res.status(401).json({ error: error.message });
        }
        return res.status(500).json({ error: error.message });
    }
});

router.post('/:draftId/files', upload.single('file'), draftController.addFileToDraft);

router.get('/:draftId/files/:fileId', draftController.getFile);

router.get('/:draftId/files/:fileId/download', draftController.downloadFile);

router.delete('/:draftId/files/:fileId', draftController.removeFileFromDraft);

router.put('/:draftId/files/:fileId', upload.single('file'), draftController.updateFileInDraft);

module.exports = router;

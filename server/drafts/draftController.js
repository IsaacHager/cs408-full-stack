const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const mongoose = require('mongoose');
const Draft = require('./draft');
const { getGridFSBucket } = require('./gridfs');
const { ValidationError, UserNotFoundError, UnauthorizedError } = require('../../utils/authentication');

exports.addFileToDraft = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { draftId } = req.params;
    const userId = req.cookies?.userId;

    if (!userId) {
      throw new UnauthorizedError('Unauthorized: Invalid session.');
    }

    const bucket = getGridFSBucket();
    const readableStream = Readable.from(req.file.buffer);

    const uploadStream = bucket.openUploadStream(req.file.originalname, {
      contentType: req.file.mimetype
    });

    readableStream.pipe(uploadStream);

    uploadStream.on('error', (error) => {
      return res.status(500).json({ error: error.message });
    });

    uploadStream.on('finish', async () => {
      const fileMetadata = {
        fileId: uploadStream.id,
        fileName: req.file.originalname,
        contentType: req.file.mimetype,
        fileSize: req.file.size
      };

      const draft = await Draft.findOneAndUpdate(
        { _id: draftId, userId },
        { $push: { files: fileMetadata } },
        { new: true, runValidators: true }
      );

      if (!draft) {
        await bucket.delete(uploadStream.id);
        return res.status(404).json({ error: 'Draft not found' });
      }

      return res.status(201).json({ data: draft });
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return res.status(401).json({ error: error.message });
    }
    console.log(error.message);
    return res.status(500).json({ error: error.message });
  }
};

exports.downloadFile = async (req, res) => {
  try {
    const userId = req.cookies?.userId;

    if (!userId) {
      throw new UnauthorizedError('Unauthorized: Invalid session.');
    }

    const { draftId, fileId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(draftId) || !mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Invalid draftId or fileId' });
    }

    const _id = new mongoose.Types.ObjectId(fileId);

    const draft = await Draft.findOne({
      _id: draftId,
      userId,
      'files.fileId': _id
    });

    if (!draft) {
      return res.status(404).json({ error: 'Draft or file not found' });
    }

    const bucket = getGridFSBucket();
    const files = await bucket.find({ _id }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }

    const file = files[0];
    const downloadName = file.filename || 'downloaded-file';
    res.set('Content-Type', file.contentType || 'application/octet-stream');
    res.set('Content-Disposition', `attachment; filename="${encodeURIComponent(downloadName)}"`);
    res.set('Cache-Control', 'no-store');

    const downloadStream = bucket.openDownloadStream(_id);
    downloadStream.pipe(res);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return res.status(401).json({ error: error.message });
    }
    console.log(error.message);
    return res.status(500).json({ error: error.message });
  }
};

exports.getFile = async (req, res) => {
  try {
    const userId = req.cookies?.userId;

    if (!userId) {
      throw new UnauthorizedError('Unauthorized: Invalid session.');
    }

    const { draftId, fileId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(draftId) || !mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Invalid draftId or fileId' });
    }

    const _id = new mongoose.Types.ObjectId(fileId);

    const draft = await Draft.findOne({
      _id: draftId,
      userId,
      'files.fileId': _id
    });

    if (!draft) {
      return res.status(404).json({ error: 'Draft or file not found' });
    }

    const bucket = getGridFSBucket();
    const files = await bucket.find({ _id }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }

    const file = files[0];
    const downloadName = file.filename || 'downloaded-file';
    res.set('Content-Type', file.contentType || 'application/octet-stream');
    res.set('Content-Disposition', `inline; filename="${encodeURIComponent(downloadName)}"`);
    res.set('Cache-Control', 'no-store');

    const downloadStream = bucket.openDownloadStream(_id);
    downloadStream.pipe(res);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return res.status(401).json({ error: error.message });
    }
    console.log(error.message);
    return res.status(500).json({ error: error.message });
  }
};

exports.removeFileFromDraft = async (req, res) => {
  try {
    const { draftId, fileId } = req.params;
    const userId = req.cookies?.userId;

    if (!userId) {
      throw new UnauthorizedError('Unauthorized: Invalid session.');
    }

    const bucket = getGridFSBucket();
    const gridFsId = new mongoose.Types.ObjectId(fileId);

    await bucket.delete(gridFsId);

    const draft = await Draft.findOneAndUpdate(
      { _id: draftId, userId },
      { $pull: { files: { fileId: gridFsId } } },
      { new: true }
    );

    if (!draft) {
      return res.status(404).json({ error: 'Draft not found' });
    }

    return res.status(200).json({ data: draft });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return res.status(401).json({ error: error.message });
    }
    console.log(error.message);
    return res.status(500).json({ error: error.message });
  }
};

exports.updateFileInDraft = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { draftId, fileId } = req.params;
    const userId = req.cookies?.userId;

    if (!userId) {
      throw new UnauthorizedError('Unauthorized: Invalid session.');
    }


    if (!mongoose.Types.ObjectId.isValid(draftId) || !mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: 'Invalid draftId or fileId' });
    }

    const gridFsId = new mongoose.Types.ObjectId(fileId);

    const existingDraft = await Draft.findOne({
      _id: draftId,
      userId,
      'files.fileId': gridFsId
    });

    if (!existingDraft) {
      return res.status(404).json({ error: 'Draft or file not found' });
    }

    const bucket = getGridFSBucket();

    const existingFiles = await bucket.find({ _id: gridFsId }).toArray();
    if (existingFiles.length > 0) {
      await bucket.delete(gridFsId);
    }

    const readableStream = Readable.from(req.file.buffer);
    const uploadStream = bucket.openUploadStreamWithId(
      gridFsId,
      req.file.originalname,
      { contentType: req.file.mimetype }
    );

    await pipeline(readableStream, uploadStream);

    const updatedDraft = await Draft.findOneAndUpdate(
      { _id: draftId, userId, 'files.fileId': gridFsId },
      {
        $set: {
          'files.$.fileName': req.file.originalname,
          'files.$.contentType': req.file.mimetype,
          'files.$.fileSize': req.file.size
        }
      },
      { new: true, runValidators: true }
    );

    return res.status(200).json({ data: updatedDraft });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return res.status(401).json({ error: error.message });
    }
    console.log(error.message);
    return res.status(500).json({ error: error.message });
  }
};
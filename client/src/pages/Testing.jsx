import React, { useState, useEffect } from 'react';
import { useUser } from '../context/UserContext';
import '../App.css';
import EditTaskModal from '../components/EditTaskModal';

function Testing() {
  const [assignments, setAssignments] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [refreshDrafts, setRefreshDrafts] = useState(0);
  const [loading, setLoading] = useState(true);
  const { user } = useUser();
  const [currentDraft, setCurrentDraft] = useState(null);
  const [refreshCurrentDraft, setRefreshCurrentDraft] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editTask, setEditTask] = useState(null);

  async function createDraft(e) {
    e.preventDefault();

    const form = e.currentTarget;
    const formData = new FormData(form);
    const title = formData.get('title');
    const assignmentId = formData.get('assignment');

    const assignment = assignments.find(a => String(a.id) === String(assignmentId));
    const courseId = assignment.course_id;

    try {
      const response = await fetch('/api/draft', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canvasAssignmentId: assignmentId, canvasCourseId: courseId, title }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error);
      }

      setRefreshDrafts(prev => prev + 1);

    } catch (error) {
      console.error('Error creating draft:', error);
    }
  }

  async function deleteDraft(draftId) {
    try {
      const response = await fetch(`/api/draft/${draftId}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error);
      }

      setCurrentDraft(null);
      setRefreshCurrentDraft(prev => prev + 1);
      setRefreshDrafts(prev => prev + 1);

    } catch (error) {
      console.error('Error deleting draft:', error);
    }
  }

  async function showDraft(e) {
    e.preventDefault();

    const form = e.currentTarget;
    const formData = new FormData(form);
    const draft = formData.get('draft');

    setCurrentDraft({ _id: draft });
    setRefreshCurrentDraft(prev => prev + 1);
  }

  async function editDraft(e) {
    e.preventDefault();

    const form = e.currentTarget;
    const formData = new FormData(form);
    const title = formData.get('title');
    const assignment = formData.get('assignment');

    try {
      const response = await fetch(`/api/draft/${currentDraft._id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title, assignment }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error);
      }

      setRefreshDrafts(prev => prev + 1);
      setRefreshCurrentDraft(prev => prev + 1);

    } catch (error) {
      console.error('Error updating draft:', error);
    }
  }

  async function uploadFile(e) {
    e.preventDefault();

    const form = e.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch(`/api/draft/${currentDraft._id}/files`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error);
      }

      setRefreshCurrentDraft(prev => prev + 1);

    } catch (error) {
      console.error('Error uploading file:', error);
    }
  }

  async function handleDeleteFile(fileId) {
    if (!currentDraft?._id || !user?.id) return;

    try {
      const response = await fetch(`/api/draft/${currentDraft._id}/files/${fileId}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete file');
      }

      setRefreshCurrentDraft(prev => prev + 1);

    } catch (error) {
      console.error('Error deleting file:', error);
    }
  }

  async function handleCloseModal() {
    set
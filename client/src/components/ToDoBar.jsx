import { useState, useEffect } from 'react';
import { useUser } from '../context/UserContext';
import ToDoTask from './ToDoTask';
import EditTaskModal from './EditTaskModal';
import LoadingSpinner from './LoadingSpinner';

function ToDoBar({ params = {} }) {
    const {
        draftId: paramDraftId,
        draft: paramDraft,
        showHeader = true,
        onTaskChanged,
    } = params;

    const draftId = paramDraftId || paramDraft?._id;

    const [todos, setTodos] = useState(paramDraft?.todos || []);
    const [collapsedTasks, setCollapsedTasks] = useState({});
    const [editTask, setEditTask] = useState(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [refreshTasks, setRefreshTasks] = useState(0);
    const { user } = useUser();

    useEffect(() => {
        if (paramDraft) {
            setTodos(paramDraft.todos || []);
        }
    }, [paramDraft]);

    async function handleCloseModal() {
        setLoading(true);
        setIsModalOpen(false);
        setRefreshTasks(prev => prev + 1);
        onTaskChanged?.();
        setEditTask(null);
        setLoading(false);

        console.log(`Task order: ${parentTasks.map((t) => t.task).join(', ')}`);
    }

    const toggleCollapse = (taskId) => {
        setCollapsedTasks((prev) => ({
            ...prev,
            [taskId]: !prev[taskId],
        }));
    };

    async function handleToggleTask(taskId, isCompleted) {
        if (!draftId || !user?.id) return;

        setTodos((prev) =>
            prev.map((t) => (t._id === taskId ? { ...t, isCompleted } : t))
        );

        try {
            const response = await fetch(
                `/api/draft/${draftId}/todos/${taskId}`,
                {
                    method: 'PUT',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ isCompleted }),
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Failed to update task status');
            }

            setRefreshTasks(prev => prev + 1);
            onTaskChanged?.();

        } catch (error) {
            console.error('Error toggling task:', error);
            setTodos((prev) =>
                prev.map((t) => (t._id === taskId ? { ...t, isCompleted: !isCompleted } : t))
            );
        }
    }

    async function handleDeleteTask(taskId) {
        if (!draftId || !user?.id) return;

        try {
            setLoading(true);
            const getAllDescendantIds = (id) => {
                const directChildren = (todos || []).filter(
                    (t) => t.parentId && String(t.parentId) === String(id)
                );
                return [
                    id,
                    ...directChildren.flatMap((child) => getAllDescendantIds(child._id)),
                ];
            };

            const idsToDelete = getAllDescendantIds(taskId);

            const deletePromises = idsToDelete.map(async (id) => {
                const response = await fetch(
                    `/api/draft/${draftId}/todos/${id}`,
                    {
                        method: 'DELETE',
                        credentials: 'include',
                    }
                );

                if (!response.ok) {
                    const data = await response.json();
                    throw new Error(data.error || `Failed to delete task ${id}`);
                }
            });

            await Promise.all(deletePromises);

            setRefreshTasks(prev => prev + 1);
            onTaskChanged?.();
            setLoading(false);

        } catch (error) {
            console.error('Error recursively deleting task: ', error);
        }
    }

    async function handleEditTask(taskId) {
        setEditTask(taskId);
        setIsModalOpen(true);
    }

    async function handleAddTask() {
        setEditTask(null);
        setIsModalOpen(true);
    }

    const parentTasks = todos
        ?.filter((t) => !t.parentId)
        .sort((a, b) => b.priority - a.priority || new Date(a.createdAt) - new Date(b.createdAt));

    useEffect(() => {
        if (paramDraft || !user?.id || !draftId) return;

        const fetchTodos = async () => {
            try {
                const response = await fetch(`/api/draft/${draftId}/todos`, {
                    credentials: 'include',
                });

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.error || 'Failed to load todos');
                }

                setTodos(Array.isArray(data) ? data : []);
            } catch (error) {
                console.error('Error loading todos:', error);
                setTodos([]);
            }
        };

        setLoading(true);
        fetchTodos();
        setLoading(false);
    }, [draftId, refreshTasks]);

    return (
        <aside className={`bg-slate-600 w-full h-full overflow-y-auto ${showHeader ? 'border-2 border-slate-600 p-2 space-y-2' : 'p-0'}`}>
            {showHeader && (
                <div className="flex flex-row justify-between text-slate-100">
                    ToDo: {todos?.length || 0} Task{todos?.length === 1 ? '' : 's' || 's'}
                    <button
                        onClick={handleAddTask}
                        className="tactile-button !w-6 !h-6 pb-1"
                    >
                        +
                    </button>
                </div>
            )}

            {parentTasks.length > 0 ? (
                <ul className={`min-w-0 divide-y divide-slate-700 bg-slate-800 ${showHeader ? 'mt-2' : ''}`}>
                    {parentTasks?.map((task, index) => (
                        <ToDoTask
                            key={task._id || index}
                            task={task}
                            allTasks={todos}
                            toggleCollapse={toggleCollapse}
                            collapsedTasks={collapsedTasks}
                            handleToggleTask={handleToggleTask}
                            handleEditTask={handleEditTask}
                            handleDeleteTask={handleDeleteTask}
                        />
                    ))}
                </ul>
            ) : (
                <p className="px-3 py-2 text-sm italic text-slate-300 bg-slate-700/50">
                    No tasks
                </p>
            )}
            {loading &&
                <LoadingSpinner />
            }

            <EditTaskModal
                task={editTask}
                draftId={draftId}
                parentId={null}
                isOpen={isModalOpen}
                onClose={handleCloseModal}
            />
        </aside>
    )
}

export default ToDoBar;
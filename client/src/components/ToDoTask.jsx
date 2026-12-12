import XButton from './XButton';

function ToDoTask({
    task,
    allTasks,
    toggleCollapse,
    collapsedTasks,
    handleToggleTask,
    handleEditTask,
    handleDeleteTask,
    depth = 0
}) {
    const isCollapsed = Boolean(collapsedTasks[task._id]);
    const subtasks = allTasks
        ?.filter((t) => t.parentId && String(t.parentId) === String(task._id))
        .sort((a, b) => b.priority - a.priority || new Date(a.createdAt) - new Date(b.createdAt));
    const hasSubtasks = subtasks.length > 0;

    const getTaskTotalTime = (task, allTasks) => {
        const children = allTasks.filter(
            (t) => t.parentId && String(t.parentId) === String(task._id)
        );

        if (children.length === 0) {
            return Number(task.timeMinutes) || 0;
        }

        return children.reduce(
            (sum, child) => sum + getTaskTotalTime(child, allTasks),
            Number(task.timeMinutes) || 0
        );
    };

    const taskTotalTime = getTaskTotalTime(task, allTasks);

    return (
        <li className="flex flex-col min-w-0 text-sm text-slate-200">
            <div
                style={{ paddingLeft: `${12 + depth * 20}px` }}
                className="flex items-center min-w-0 justify-between pr-3 py-2 hover:bg-slate-800/60 transition-colors"
            >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                    {depth > 0 && (
                        <span className="text-slate-500 text-xs shrink-0">↳</span>
                    )}

                    {hasSubtasks && (
                        <button
                            type="button"
                            aria-label="Collapse or expand task"
                            onClick={() => toggleCollapse(task._id)}
                            className="text-slate-400 hover:text-white transition-transform shrink-0"
                        >
                            <svg
                                className={`w-3.5 h-3.5 transition-transform duration-150 ${isCollapsed ? '-rotate-90' : 'rotate-0'}`}
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth="2"
                                    d="M19 9l-7 7-7-7"
                                />
                            </svg>
                        </button>
                    )}

                    <input
                        type="checkbox"
                        checked={task.isCompleted || false}
                        aria-label={`Mark "${task.title}" as complete`}
                        onChange={(e) => handleToggleTask(task._id, e.target.checked)}
                        className="h-3.5 w-3.5 border-slate-500 text-sky-500 cursor-pointer shrink-0"
                    />

                    <button
                        type="button"
                        onClick={() => handleEditTask(task)}
                        className={`text-left truncate flex-1 min-w-0 hover:text-white ${task.isCompleted ? 'line-through text-slate-400' : ''}`}
                    >
                        {task.task || 'Untitled Task'}
                    </button>

                    {taskTotalTime > 0 && (
                        <span className="text-xs text-slate-400 shrink-0">
                            ({taskTotalTime} mins)
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-2">
                    <XButton tag="Delete Task" onClick={() => handleDeleteTask(task._id)} />
                </div>
            </div>

            {hasSubtasks && !isCollapsed && (
                <ul className="flex min-w-0 flex-col divide-y divide-slate-700/60">
                    {subtasks.map((subtask, subIndex) => (
                        <ToDoTask
                            key={subtask._id || subIndex}
                            task={subtask}
                            allTasks={allTasks}
                            toggleCollapse={toggleCollapse}
                            collapsedTasks={collapsedTasks}
                            handleToggleTask={handleToggleTask}
                            handleEditTask={handleEditTask}
                            handleDeleteTask={handleDeleteTask}
                            depth={depth + 1}
                        />
                    ))}
                </ul>
            )}
        </li>
    );
}

export default ToDoTask;
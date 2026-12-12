import React, { useState, useEffect } from 'react';
import { DataGrid } from '@mui/x-data-grid';
import { Box, Chip } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import '../App.css';
import LoadingSpinner from '../components/LoadingSpinner';
import CreateDraftModal from '../components/CreateDraftModal';

function Search() {
  const { user } = useUser();
  const navigate = useNavigate();
  const [draftModalAssignment, setDraftModalAssignment] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const handleDraftClick = (e, row) => {
    e.stopPropagation();

    if (row.hasDraft && row.draftId) {
      navigate(`/draft/${row.draftId}`);
    } else {
      setDraftModalAssignment(row);
    }
  };

  const handleDraftCreated = (assignmentId, newDraftId) => {
    setDraftModalAssignment(null);
    setRows((prevRows) =>
      prevRows.map((item) =>
        String(item.id) === String(assignmentId)
          ? { ...item, hasDraft: true, draftId: newDraftId }
          : item
      )
    );
    navigate(`/draft/${newDraftId}`);
  };

  const columns = [
    {
      field: 'name',
      headerName: 'Name',
      flex: 1.5,
      minWidth: 200,
    },
    {
      field: 'course_name',
      headerName: 'Class',
      flex: 1,
      minWidth: 150,
      renderCell: (params) => (
        <Chip
          label={params.value || `Course ${params.row.course_id}`}
          size="meduim"
          className="!text-slate-200 !rounded-none"
        />
      ),
    },
    {
      field: 'points_possible',
      headerName: 'Points',
      type: 'number',
      align: 'left',
      headerAlign: 'left',
      flex: 0.5,
      minWidth: 100,
      valueFormatter: (value) => (value !== null && value !== undefined ? `${value} pts` : '0 pts'),
    },
    {
      field: 'due_at',
      headerName: 'Due Date',
      flex: 1,
      minWidth: 180,
      sortComparator: (v1, v2, cellParams1, cellParams2) => {
        if (!v1 && !v2) return 0;

        const sortDirection = cellParams1.api.getSortModel()[0]?.sort;
        const multi = sortDirection === 'desc' ? 1 : -1;

        if (!v1) return -1 * multi;
        if (!v2) return 1 * multi;

        return new Date(v1).getTime() - new Date(v2).getTime();
      },
      valueFormatter: (value) => {
        if (!value) return 'No Due Date';

        return new Date(value).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      },
    },
    {
      field: 'actions',
      headerName: '',
      width: 135,
      maxWidth: 135,
      sortable: false,
      filterable: false,
      renderCell: (params) => {
        const isDraft = Boolean(params.row.hasDraft);

        return (
          <div className="w-full h-full flex items-center justify-center">
            <button
              type="button"
              className="tactile-button !w-full max-w-[140px] !h-9 !px-4 !py-1.5 !border-b-4 active:!border-b-2"
              onClick={(e) => handleDraftClick(e, params.row)}
            >
              {isDraft ? 'Go to Draft' : 'New draft'}
            </button>
          </div>
        );
      },
    },
  ];

  useEffect(() => {
    const fetchCanvasData = async () => {
      try {
        const [assignmentsRes, draftsRes] = await Promise.all([
          fetch('/api/canvas/assignments', { credentials: 'include' }),
          fetch('/api/draft', { credentials: 'include' })
        ]);

        const assignmentsData = await assignmentsRes.json();
        const draftsData = await draftsRes.json();

        const draftsArray = draftsData.data;

        const draftMap = new Map();
        if (Array.isArray(draftsArray)) {
          draftsArray.forEach((draft) => {
            draftMap.set(String(draft.canvasAssignmentId), draft);
          });
        }

        const mergedRows = assignmentsData.map((assignment) => {
          const existingDraft = draftMap.get(String(assignment.id));
          return {
            ...assignment,
            hasDraft: Boolean(existingDraft),
            draftId: existingDraft?._id || null,
          };
        });

        setRows(mergedRows);
      } catch (error) {
        console.error('Error loading Canvas data:', error);
      } finally {
        setLoading?.(false);
      }
    };
    fetchCanvasData();
  }, [user?.id]);

  if (loading) {
    return (
      <LoadingSpinner />
    );
  }

  return (
    <Box sx={{ p: 4, height: '90%', width: '100%' }}>
      {/* <Typography variant="h5" gutterBottom>
          Canvas LMS Assignments
        </Typography> */}

      <DataGrid
        rows={rows}
        columns={columns}
        pageSizeOptions={[5, 10, 25]}
        initialState={{
          pagination: { paginationModel: { pageSize: 10 } },
        }}
        disableRowSelectionOnClick
        className="w-full !rounded-none !border-2 !border-slate-900 !bg-slate-700 !text-slate-100
    [&_.MuiDataGrid-columnHeader]:!bg-slate-800 [&_.MuiTablePagination-root]:!text-slate-200"
        slotProps={{
          columnHeaders: {
            className: '!bg-slate-800 !text-slate-100 !font-bold !border-b-2 !border-slate-900',
          },
          row: {
            className: '!bg-slate-700 hover:!bg-slate-600 !border-b !border-dashed !border-slate-500',
          },
          cell: {
            className: '!border-none focus:!outline-none focus-within:!outline-none',
          },
          footer: {
            className: '!bg-slate-800 !text-slate-200 !border-t-2 !border-slate-900',
          },
          baseIconButton: {
            className: '!text-slate-200 hover:!bg-slate-700',
          },
        }}
      />
      <CreateDraftModal
        isOpen={Boolean(draftModalAssignment)}
        onClose={() => setDraftModalAssignment(null)}
        assignment={draftModalAssignment}
        userId={user?.id}
        onDraftCreated={handleDraftCreated}
      />
    </Box>
  );
}

export default Search;

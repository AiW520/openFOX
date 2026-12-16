/** Project drawer list for generic canvas Frames. */
import React, { useCallback, useMemo, useState } from 'react';
import { Input, Button, MessagePlugin } from 'tdesign-react';
import {
  SearchIcon,
  DeleteIcon,
  AddIcon,
  EditIcon,
  FileCopyIcon,
} from 'tdesign-icons-react';
import {
  PlaitBoard,
  PlaitElement,
  Path,
  RectangleClient,
  Transforms,
  clearSelectedElement,
  addSelectedElement,
} from '@plait/core';
import {
  PlaitFrame,
  getFrameDisplayName,
  isFrameElement,
} from '../../types/frame.types';
import { FrameTransforms } from '../../plugins/with-frame';
import { useDrawnix } from '../../hooks/use-drawnix';
import { AddFrameDialog } from './AddFrameDialog';
import { duplicateFrame, focusFrame } from '../../utils/frame-duplicate';
import {
  ContextMenu,
  useContextMenuState,
  type ContextMenuEntry,
} from '../shared';
import { useConfirmDialog } from '../dialog/ConfirmDialog';

interface FrameInfo {
  frame: PlaitFrame;
  path: Path;
  width: number;
  height: number;
  childCount: number;
}

function getFrameInfos(board: PlaitBoard | null): FrameInfo[] {
  if (!board) return [];
  return board.children.flatMap((element, index) => {
    if (!isFrameElement(element)) return [];
    const frame = element as PlaitFrame;
    const rectangle = RectangleClient.getRectangleByPoints(frame.points);
    return [
      {
        frame,
        path: [index],
        width: rectangle.width,
        height: rectangle.height,
        childCount: board.children.filter(
          (child) =>
            (child as PlaitElement & { frameId?: string }).frameId === frame.id
        ).length,
      },
    ];
  });
}

export const FramePanel: React.FC = () => {
  const { board } = useDrawnix();
  const { confirm, confirmDialog } = useConfirmDialog();
  const [searchQuery, setSearchQuery] = useState('');
  const [addDialogVisible, setAddDialogVisible] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const {
    contextMenu,
    open: openContextMenu,
    close: closeContextMenu,
  } = useContextMenuState<FrameInfo>();
  const frames = useMemo(() => getFrameInfos(board), [board, board?.children]);
  const filteredFrames = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return query
      ? frames.filter((info) =>
          getFrameDisplayName(info.frame).toLowerCase().includes(query)
        )
      : frames;
  }, [frames, searchQuery]);

  const selectFrame = useCallback(
    (info: FrameInfo, additive = false) => {
      if (!board) return;
      const next = additive ? new Set(selectedIds) : new Set<string>();
      if (next.has(info.frame.id)) next.delete(info.frame.id);
      else next.add(info.frame.id);
      if (next.size === 0) next.add(info.frame.id);
      setSelectedIds(next);
      clearSelectedElement(board);
      frames
        .filter((item) => next.has(item.frame.id))
        .forEach((item) => addSelectedElement(board, item.frame));
      focusFrame(board, info.frame);
    },
    [board, frames, selectedIds]
  );

  const deleteFrame = useCallback(
    async (info: FrameInfo) => {
      if (!board) return;
      const ids =
        selectedIds.has(info.frame.id) && selectedIds.size > 1
          ? selectedIds
          : new Set([info.frame.id]);
      if (
        !(await confirm({
          title: ids.size > 1 ? '确认删除选中的 Frame' : '确认删除 Frame',
          description: 'Frame 及其绑定内容将被删除，此操作不可撤销。',
          confirmText: '删除',
          cancelText: '取消',
          danger: true,
        }))
      )
        return;
      const elements = FrameTransforms.getFrameContents(board, ids);
      if (elements.length) board.deleteFragment(elements);
      setSelectedIds(new Set());
      MessagePlugin.success('Frame 已删除');
    },
    [board, confirm, selectedIds]
  );

  const duplicate = useCallback(
    (info: FrameInfo) => {
      if (!board) return;
      duplicateFrame(board, info.frame, 'zh');
      MessagePlugin.success('Frame 已复制');
    },
    [board]
  );

  const finishRename = useCallback(
    (info: FrameInfo) => {
      if (!board) return;
      const name = editingName.trim();
      if (name && name !== info.frame.name)
        Transforms.setNode(board, { name } as any, info.path);
      setEditingId(null);
      setEditingName('');
    },
    [board, editingName]
  );

  const contextItems = useMemo<ContextMenuEntry<FrameInfo>[]>(
    () => [
      {
        key: 'rename',
        label: '重命名',
        icon: <EditIcon />,
        onSelect: (info) => {
          setEditingId(info.frame.id);
          setEditingName(info.frame.name || '');
        },
      },
      {
        key: 'duplicate',
        label: '复制',
        icon: <FileCopyIcon />,
        onSelect: duplicate,
      },
      {
        key: 'delete',
        label: '删除',
        icon: <DeleteIcon />,
        onSelect: (info) => void deleteFrame(info),
      },
    ],
    [deleteFrame, duplicate]
  );

  if (!board) return <div className="frame-panel__empty">画布未初始化</div>;
  return (
    <div className="frame-panel">
      <div className="frame-panel__filter">
        <Input
          placeholder="搜索 Frame..."
          value={searchQuery}
          onChange={setSearchQuery}
          prefixIcon={<SearchIcon />}
          size="small"
        />
      </div>
      <div className="frame-panel__toolbar">
        <Button
          variant="outline"
          size="small"
          icon={<AddIcon />}
          onClick={() => setAddDialogVisible(true)}
        >
          添加 Frame
        </Button>
      </div>
      {filteredFrames.length === 0 ? (
        <div className="frame-panel__empty">
          <p>{frames.length ? '没有匹配的 Frame' : '当前画布没有 Frame'}</p>
        </div>
      ) : (
        <div className="frame-panel__list">
          {filteredFrames.map((info) => (
            <div
              key={info.frame.id}
              className={`frame-panel__item${
                selectedIds.has(info.frame.id)
                  ? ' frame-panel__item--active'
                  : ''
              }`}
              onClick={(event) =>
                selectFrame(
                  info,
                  event.shiftKey || event.metaKey || event.ctrlKey
                )
              }
              onContextMenu={(event) => {
                event.preventDefault();
                openContextMenu(event, info);
              }}
            >
              <div className="frame-panel__item-content">
                {editingId === info.frame.id ? (
                  <Input
                    autofocus
                    value={editingName}
                    onChange={setEditingName}
                    onBlur={() => finishRename(info)}
                    onEnter={() => finishRename(info)}
                    size="small"
                  />
                ) : (
                  <span className="frame-panel__item-name">
                    {getFrameDisplayName(info.frame)}
                  </span>
                )}
                <span className="frame-panel__item-meta">
                  {info.width} × {info.height}
                  {info.childCount > 0 && ` · ${info.childCount} 个元素`}
                </span>
              </div>
              <div className="frame-panel__item-action-buttons">
                <Button
                  variant="text"
                  size="small"
                  theme="danger"
                  icon={<DeleteIcon />}
                  onClick={(event) => {
                    event.stopPropagation();
                    void deleteFrame(info);
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      <AddFrameDialog
        visible={addDialogVisible}
        board={board}
        onClose={() => setAddDialogVisible(false)}
      />
      <ContextMenu
        state={contextMenu}
        items={contextItems}
        onClose={closeContextMenu}
      />
      {confirmDialog}
    </div>
  );
};

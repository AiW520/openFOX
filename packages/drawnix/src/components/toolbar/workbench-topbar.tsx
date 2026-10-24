import React from 'react';
import { ATTACHED_ELEMENT_CLASS_NAME, BoardTransforms, PlaitBoard } from '@plait/core';
import { ArrowLeft, Focus, Layers, SlidersHorizontal, Upload } from 'lucide-react';
import { useDrawnix, DialogType } from '../../hooks/use-drawnix';
import { useI18n } from '../../i18n';
import { generateUUID } from '../../utils/runtime-helpers';
import { queueProviderSettingsNavigation } from '../settings-dialog/provider-settings-navigation';
import { SiteShare } from './site-share';
import './workbench-topbar.scss';
import { useCompactScreen } from '../../hooks/use-compact-screen';
import { WorkbenchActions } from './workbench-actions';
import { addImage } from '../../utils/image';

export const WorkbenchTopbar = React.memo(function WorkbenchTopbar({
  taskButtonRef,
  batchAvailable,
  onBackToNewHome,
  onSwitchToLegacy,
}: {
  taskButtonRef: (element: HTMLDivElement | null) => void;
  batchAvailable: boolean;
  onBackToNewHome?: () => void;
  onSwitchToLegacy?: () => void;
}) {
  const { board, setAppState, openDialog } = useDrawnix();
  const { language } = useI18n();
  const zh = language === 'zh';
  const compact = useCompactScreen();

  return (
    <header
      className={`workbench-topbar ${ATTACHED_ELEMENT_CLASS_NAME}`}
      data-testid="workbench-topbar"
    >
      <button
        type="button"
        className="workbench-topbar__brand"
        aria-label={zh ? '返回工作台首页' : 'Back to workbench home'}
        title={zh ? '返回工作台首页' : 'Back to workbench home'}
        onClick={onBackToNewHome}
      >
        <ArrowLeft size={14} aria-hidden="true" />
        {!compact && <img src="/brand/openfox-mark.png" alt="" width={24} height={24} style={{ borderRadius: 6 }} />}
        <span>{compact ? (zh ? '首页' : 'Home') : 'OpenFox'}</span>
      </button>
      <div
        className="workbench-topbar__version"
        role="group"
        aria-label={zh ? '切换画布' : 'Switch canvas'}
        data-testid="workbench-version-switcher"
      >
        <button type="button" data-canvas-entry="legacy" aria-pressed="true">
          {zh ? '自由画布' : 'Free canvas'}
        </button>
        <button type="button" data-canvas-entry="new" aria-pressed="false" onClick={onSwitchToLegacy}>
          {zh ? '无限画布' : 'Infinite canvas'}
        </button>
      </div>
      <WorkbenchActions><nav
        className="workbench-topbar__actions"
        aria-label={zh ? '工作台快捷操作' : 'Workbench actions'}
      >
        {compact && <button type="button" className="workbench-topbar__button" disabled={!board} onClick={() => { if (board) BoardTransforms.fitViewport(board); }}><Focus size={16} /><span>回到内容</span></button>}
        {compact && <button type="button" className="workbench-topbar__button" disabled={!board} onClick={() => { if (board) void addImage(board); }}><Upload size={16} /><span>上传图片</span></button>}
        <button
          type="button"
          className="workbench-topbar__button"
          data-testid="workbench-config"
          aria-label={zh ? '配置' : 'Settings'}
          onClick={() => {
            queueProviderSettingsNavigation({
              action: 'select', profileId: 'legacy-default',
            });
            setAppState((prev) => ({ ...prev, openSettings: true }));
          }}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>{zh ? '配置' : 'Settings'}</span>
        </button>
        {batchAvailable && (
          <button
            type="button"
            className="workbench-topbar__button workbench-topbar__batch"
            data-testid="workbench-batch"
            onClick={() =>
              openDialog(DialogType.aiImageGeneration, {
                imageGenerationMode: 'batch',
                prefillId: generateUUID(),
              })
            }
          >
            <Layers size={16} aria-hidden="true" />
            <span>{zh ? '批量生图' : 'Batch images'}</span>
          </button>
        )}
        <div className="workbench-topbar__task-slot" ref={taskButtonRef} />
      </nav>
      <SiteShare
        container={board ? PlaitBoard.getBoardContainer(board) : null}
      />
      {compact && <p className="workbench-topbar__touch-help">用左侧“工具”选择画笔或文字，右上角调整缩放；找不到画面时点“回到内容”。</p>}
      </WorkbenchActions>
    </header>
  );
});

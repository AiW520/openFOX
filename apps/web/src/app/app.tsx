import { PendingPersistence } from './pending-persistence';
import { OPENFOX_KEYS_URL, OPENFOX_WALLET_URL } from '../../../../packages/drawnix/src/utils/provider-base-url';
import { API_AUTH_ERROR_EVENT, type ApiAuthErrorDetail, classifyApiAccountError } from '../../../../packages/drawnix/src/utils/api-auth-error-event';
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  lazy,
  Suspense,
  type SyntheticEvent,
} from 'react';
import { LoaderCircle, RefreshCw, X } from 'lucide-react';
import {
  WorkspaceService,
  migrateToWorkspace,
  isWorkspaceMigrationCompleted,
  Board,
  BoardChangeData,
  TreeNode,
  crashRecoveryService,
  safeReload,
  useDocumentTitle,
  markTabSyncVersion,
  requestServiceWorkerIdlePrefetch,
  MessagePlugin,
} from '@drawnix/drawnix/runtime';
import type {
  PlaitBoard,
  PlaitOperation,
  PlaitElement,
  PlaitTheme,
  Viewport,
} from '@plait/core';
import { ErrorFallbackUI, safeModeReload, goToDebug } from './ErrorBoundary';
import { collectAndDownloadErrorLog } from '../utils/error-log-exporter';
import {
  readExperienceVersion,
  writeExperienceVersion,
  shouldShowWorkbenchHome,
  markWorkbenchHomeSeen,
  type ExperienceVersion,
} from './experience-version';
import styles from './app.module.scss';
import { createExperienceNavigation } from './experience-navigation';
import { useCompactScreen } from '../../../../packages/drawnix/src/hooks/use-compact-screen';
import { createCachedLoader } from '../../../../packages/drawnix/src/utils/cached-loader';
import { useEntryTransition, type EntryTarget } from './use-entry-transition';

const loadHome = createCachedLoader(() =>
  import('../../../../packages/drawnix/src/components/new-experience/NewExperienceHome').then((module) => ({
    default: module.NewExperienceHome,
  }))
);
const NewExperienceHome = lazy(loadHome);
const NewExperienceSettingsOverlay = lazy(() =>
  import('../../../../packages/drawnix/src/components/new-experience/NewExperienceSettingsOverlay').then((module) => ({
    default: module.NewExperienceSettingsOverlay,
  }))
);

const loadDrawnix = createCachedLoader(() =>
  import('@drawnix/drawnix').then((module) => ({
    default: module.Drawnix,
  }))
);
const Drawnix = lazy(loadDrawnix);
const loadNewCanvasHost = createCachedLoader(() =>
  import('../../../../packages/drawnix/src/workflow-mode/host/NewCanvasHost').then(module => ({
    default: module.NewCanvasHost,
    preload: module.preloadWorkflowCanvas,
  }))
);
const NewCanvasHost = lazy(loadNewCanvasHost);

function preloadCanvasEntry(version: ExperienceVersion): Promise<unknown> {
  return version === 'new' ? loadNewCanvasHost().then(module => module.preload()) : loadDrawnix();
}

function preloadEntry(target: EntryTarget): Promise<unknown> {
  return target === 'home' ? loadHome() : preloadCanvasEntry(target);
}

const entryNames = { home: '工作台', legacy: '自由画布', new: '无限画布' };

function CanvasEntryLoading({ target }: { target: EntryTarget }) {
  return <div className={styles.entryLoading} data-testid="entry-loading" role="status" aria-live="polite">
    <div className={styles.entryLoadingHeader} aria-hidden="true"><strong>OpenFox</strong><span>{entryNames[target]}</span></div>
    <div className={styles.entryLoadingBody}>
      <LoaderCircle className={styles.loadingIndicator} size={20} aria-hidden="true" />
      <span>正在打开{entryNames[target]}...</span>
    </div>
  </div>;
}

// 节流保存 viewport 的间隔（毫秒）
const VIEWPORT_SAVE_DEBOUNCE = 500;
// URL 参数名
const BOARD_URL_PARAM = 'board';
const BOARD_CLOSE_SNAPSHOT_KEY = 'aitu_board_close_snapshot_v1';

// Global flag to prevent duplicate initialization in StrictMode
let appInitialized = false;

async function refreshBoardViewportBounds(board: PlaitBoard): Promise<void> {
  const { PlaitBoard, initializeViewBox, updateViewBox, updateViewportOffset } =
    await import('@plait/core');
  if (!PlaitBoard.getBoardContainer(board)?.isConnected) return;
  initializeViewBox(board);
  updateViewBox(board);
  updateViewportOffset(board);
}

type BoardPersistencePayload = {
  children: PlaitElement[];
  viewport?: Viewport;
  theme?: PlaitTheme;
};

type BoardCloseSnapshot = BoardPersistencePayload & {
  boardId: string;
  updatedAt: number;
};

type BootController = {
  markReady: () => void;
  markError: (message?: string) => void;
  setProgress?: (
    progress?: number,
    options?: { tip?: string; source?: 'phase' }
  ) => void;
};

function getBootController(): BootController | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return (window as Window & { __OPENTU_BOOT__?: BootController })
    .__OPENTU_BOOT__;
}

function updateBootStatus(options: { progress?: number; tip?: string }): void {
  getBootController()?.setProgress?.(options.progress, {
    tip: options.tip,
    source: 'phase',
  });
}

/**
 * 从 URL 获取画布 ID 参数
 */
function getBoardIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get(BOARD_URL_PARAM);
}

/**
 * 更新 URL 中的画布 ID 参数（不刷新页面）
 * @param boardId 画布 ID
 * @param replace 是否使用 replaceState（默认 false，使用 pushState）
 */
function updateBoardIdInUrl(
  boardId: string | null,
  replace: boolean = false
): void {
  const url = new URL(window.location.href);
  if (url.pathname === '/workflow' || url.pathname.startsWith('/workflow/')) return;
  if (boardId) {
    url.searchParams.set(BOARD_URL_PARAM, boardId);
  } else {
    url.searchParams.delete(BOARD_URL_PARAM);
  }

  // 使用 pushState 产生历史记录，支持浏览器前进后退
  // 初始加载时使用 replaceState 避免重复记录
  if (replace) {
    window.history.replaceState({ boardId }, '', url.toString());
  } else {
    window.history.pushState({ boardId }, '', url.toString());
  }
}

function saveBoardCloseSnapshot(snapshot: BoardCloseSnapshot): void {
  try {
    localStorage.setItem(BOARD_CLOSE_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch (error) {
    console.warn('[App] Failed to save board close snapshot:', error);
  }
}

function loadBoardCloseSnapshot(): BoardCloseSnapshot | null {
  try {
    const raw = localStorage.getItem(BOARD_CLOSE_SNAPSHOT_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<BoardCloseSnapshot>;
    if (
      !parsed ||
      typeof parsed.boardId !== 'string' ||
      typeof parsed.updatedAt !== 'number' ||
      !Array.isArray(parsed.children)
    ) {
      return null;
    }
    return parsed as BoardCloseSnapshot;
  } catch (error) {
    console.warn('[App] Failed to load board close snapshot:', error);
    return null;
  }
}

function clearBoardCloseSnapshot(boardId?: string | null): void {
  try {
    const existing = loadBoardCloseSnapshot();
    if (!existing) {
      return;
    }
    if (!boardId || existing.boardId === boardId) {
      localStorage.removeItem(BOARD_CLOSE_SNAPSHOT_KEY);
    }
  } catch (error) {
    console.warn('[App] Failed to clear board close snapshot:', error);
  }
}

export function App() {
  const compactScreen = useCompactScreen();
  const [experienceVersion, setExperienceVersion] = useState<ExperienceVersion>(
    () => {
      if (window.location.pathname === '/workflow' || window.location.pathname.startsWith('/workflow/')) return 'new';
      const entry = new URLSearchParams(window.location.search).get(
        'experience'
      );
      return entry === 'new' || entry === 'legacy'
        ? entry
        : readExperienceVersion(undefined, 'new');
    }
  );
  const [showNewHome, setShowNewHome] = useState(
    () => shouldShowWorkbenchHome(new URL(window.location.href))
  );
  const [showHomeSettings, setShowHomeSettings] = useState(false);
  useEffect(() => {
    const handleAccountError = (event: Event) => {
      const detail = (event as CustomEvent<ApiAuthErrorDetail>).detail;
      const reason = detail.reason || classifyApiAccountError(detail.message);
      if (!reason) return;
      event.preventDefault();
      if (reason === 'balance') {
        MessagePlugin.warning({ content: <span>余额或令牌额度不足。<a href={OPENFOX_WALLET_URL} target="_blank" rel="noopener noreferrer">查看余额</a> · <a href={OPENFOX_KEYS_URL} target="_blank" rel="noopener noreferrer">管理令牌额度</a></span>, duration: 12000 });
        return;
      }
      MessagePlugin.info({ content: reason === 'missing' ? '请先完成 OpenFox 令牌与模型配置，输入内容已保留。' : '令牌无效或已过期，请重新配置。', duration: 5000 });
      setShowHomeSettings(true);
    };
    window.addEventListener(API_AUTH_ERROR_EVENT, handleAccountError, true);
    return () => window.removeEventListener(API_AUTH_ERROR_EVENT, handleAccountError, true);
  }, []);

  const { pending, failed, navigate, cancel } = useEntryTransition(preloadEntry);
  const isNewExperience = experienceVersion === 'new';
  const isNewHome = showNewHome;
  useEffect(() => {
    if (!compactScreen) return;
    const updateVisibleHeight = () => document.documentElement.style.setProperty(
      '--opentu-visible-height', `${window.visualViewport?.height || window.innerHeight}px`
    );
    updateVisibleHeight();
    window.visualViewport?.addEventListener('resize', updateVisibleHeight);
    window.addEventListener('resize', updateVisibleHeight);
    return () => {
      window.visualViewport?.removeEventListener('resize', updateVisibleHeight);
      window.removeEventListener('resize', updateVisibleHeight);
      document.documentElement.style.removeProperty('--opentu-visible-height');
    };
  }, [compactScreen]);
  useEffect(() => {
    const sync = () => {
      cancel();
      const url = new URL(window.location.href);
      const workflow = url.pathname === '/workflow' || url.pathname.startsWith('/workflow/');
      const version = workflow ? 'new' : url.searchParams.get('experience');
      if (version === 'new' || version === 'legacy') setExperienceVersion(version);
      setShowNewHome(shouldShowWorkbenchHome(url));
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [cancel]);
  useEffect(() => {
    writeExperienceVersion(experienceVersion);
  }, [experienceVersion]);
  const [experienceNavigation] = useState(() => createExperienceNavigation());
  const switchExperience = (version: ExperienceVersion) => {
    void navigate(version, () => {
      const url = experienceNavigation(new URL(window.location.href), version, experienceVersion);
      setExperienceVersion(version);
      setShowNewHome(!url.pathname.startsWith('/workflow') && url.searchParams.get('view') !== 'canvas');
      setShowHomeSettings(false);
      if (url.href !== window.location.href) window.history.pushState(window.history.state, '', url);
    });
  };
  const preloadIntent = (event: SyntheticEvent) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLElement>('[data-canvas-entry]')?.dataset.canvasEntry;
    if ((target === 'legacy' || target === 'new') && (isNewHome || target !== experienceVersion)) {
      void preloadCanvasEntry(target).catch(() => undefined);
    }
  };
  const [isLoading, setIsLoading] = useState(true);
  const [isDataReady, setIsDataReady] = useState(false);
  // 使用 ref 跟踪 isDataReady，避免 handleBoardChange 因闭包捕获旧值导致保存被跳过
  // Wrapper 中 BOARD_TO_AFTER_CHANGE 的 effect 只依赖 [board]，不会因为 onChange 变化而更新
  // 如果 handleBoardChange 依赖 isDataReady state，onChange 变化后旧回调中 isDataReady 永远为 false
  const isDataReadyRef = useRef(false);
  const [showCrashDialog, setShowCrashDialog] = useState(false);
  const [initError, setInitError] = useState<Error | null>(null);
  useEffect(() => {
    if (showCrashDialog || initError) return;
    const canvasRoute = /^\/workflow\/?$|^\/workflow\/canvas(?:\/|$)/.test(window.location.pathname);
    const load = !isNewHome && experienceVersion === 'new' && !canvasRoute && window.location.pathname.startsWith('/workflow/')
      ? loadNewCanvasHost()
      : preloadEntry(isNewHome ? 'home' : experienceVersion);
    void load.catch(() => undefined);
  }, [experienceVersion, initError, isNewHome, showCrashDialog]);
  const [value, setValue] = useState<{
    children: PlaitElement[];
    viewport?: Viewport;
    theme?: PlaitTheme;
  }>({ children: [] });
  // 当前画板 ID，用于更新页面标题
  const [currentBoardId, setCurrentBoardId] = useState<string | null>(null);
  const currentBoardIdRef = useRef<string | null>(null);

  // 存储最新的 viewport，用于页面关闭前保存
  const latestViewportRef = useRef<Viewport | undefined>();
  const latestBoardDataRef = useRef<BoardCloseSnapshot | null>(null);
  // 防抖定时器
  const viewportSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  // 标记是否正在处理浏览器前进后退
  const isHandlingPopStateRef = useRef<boolean>(false);
  // 保存 board 引用，用于手动触发边界更新
  const boardRef = useRef<PlaitBoard | null>(null);
  useEffect(() => {
    if (isNewExperience) return;
    const frame = requestAnimationFrame(() => {
      if (boardRef.current) void refreshBoardViewportBounds(boardRef.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [isNewExperience]);
  // 标记是否正在同步其他标签页的数据（同步期间不保存，防止旧数据覆盖新数据）
  const isSyncingRef = useRef<boolean>(false);
  // 标记本标签页是否有用户主动修改（只有用户修改过才在 visibilitychange 时保存）
  const localDirtyRef = useRef<boolean>(false);
  // 标记当前标签页是否还有未落盘的本地变更（含元素与 viewport）
  const [pendingPersistence] = useState(() => new PendingPersistence());
  const tabSyncRequestRef = useRef(0);
  const appliedSyncDataRef = useRef<BoardChangeData | null>(null);

  // 使用 useDocumentTitle hook 管理页面标题
  useDocumentTitle(currentBoardId);

  useEffect(() => {
    currentBoardIdRef.current = currentBoardId;
  }, [currentBoardId]);

  const updateLatestBoardData = useCallback(
    (
      boardId: string,
      payload: BoardPersistencePayload,
      updatedAt: number = Date.now()
    ) => {
      latestViewportRef.current = payload.viewport;
      latestBoardDataRef.current = {
        boardId,
        children: payload.children,
        viewport: payload.viewport,
        theme: payload.theme,
        updatedAt,
      };
    },
    []
  );

  const persistCloseSnapshot = useCallback(
    (reason: 'visibilitychange' | 'pagehide' | 'beforeunload') => {
      const snapshot = latestBoardDataRef.current;
      const boardId = currentBoardIdRef.current;
      if (
        !snapshot ||
        !boardId ||
        snapshot.boardId !== boardId ||
        !pendingPersistence.hasPending
      ) {
        return;
      }
      saveBoardCloseSnapshot({
        ...snapshot,
        updatedAt: Date.now(),
      });

      const workspaceService = WorkspaceService.getInstance();
      workspaceService
        .saveCurrentBoard({
          children: snapshot.children,
          viewport: snapshot.viewport,
          theme: snapshot.theme,
        })
        .catch((error: Error) => {
          console.warn(`[App] Failed to flush board on ${reason}:`, error);
        });
    },
    []
  );

  useEffect(() => {
    const bootController = getBootController();
    if (!bootController) {
      return;
    }

    if (showCrashDialog || initError || !isLoading) {
      bootController.markReady();
    }
  }, [initError, isLoading, showCrashDialog]);

  useEffect(() => {
    if (showCrashDialog || initError || isLoading) {
      return;
    }

    requestServiceWorkerIdlePrefetch(['offline-static-assets']);
  }, [initError, isLoading, showCrashDialog]);

  // Initialize workspace and handle migration
  useEffect(() => {
    const initialize = async () => {
      // 检查是否需要显示崩溃恢复对话框
      if (
        crashRecoveryService.shouldShowSafeModePrompt() &&
        !crashRecoveryService.isSafeMode()
      ) {
        setShowCrashDialog(true);
        setIsLoading(false);
        return;
      }

      // Prevent duplicate initialization in StrictMode
      if (appInitialized) {
        // 等待 workspaceService 完全初始化
        const workspaceService = WorkspaceService.getInstance();
        // 首屏壳子已可挂载，不再等待工作区数据恢复完成才结束启动遮罩。
        setIsLoading(false);
        await workspaceService.waitForInitialization();
        // 使用 switchBoard 确保加载完整数据
        const currentBoardId = workspaceService.getState().currentBoardId;
        // 验证画板是否存在，防止旧状态中的 currentBoardId 指向不存在的画板

        if (
          currentBoardId &&
          workspaceService.getBoardMetadata(currentBoardId)
        ) {
          const currentBoard = await workspaceService.switchBoard(
            currentBoardId
          );
          const nextData = {
            children: currentBoard.elements || [],
            viewport: currentBoard.viewport,
            theme: currentBoard.theme,
          };
          updateLatestBoardData(
            currentBoard.id,
            nextData,
            currentBoard.updatedAt
          );
          setValue(nextData);
        }
        setIsLoading(false);
        // 标记加载完成
        crashRecoveryService.markLoadingComplete();
        return;
      }
      appInitialized = true;

      try {
        const workspaceService = WorkspaceService.getInstance();
        // boot loading 只覆盖首屏壳子资源，不阻塞后续工作区初始化与缓存预热。
        setIsLoading(false);
        await workspaceService.initialize();

        // Check and perform migration if needed
        const migrated = await isWorkspaceMigrationCompleted();
        if (!migrated) {
          await migrateToWorkspace();
        }

        // 安全模式：优先复用已有的空白安全模式画板，否则创建新的
        if (crashRecoveryService.isSafeMode()) {
          // 查找已有的安全模式画板（名称以 "安全模式" 开头且元素为空）
          const allBoards = workspaceService.getAllBoards();
          const safeModeBoard = allBoards.find(
            (b) =>
              b.name.startsWith('安全模式') &&
              (!b.elements || b.elements.length === 0)
          );

          if (safeModeBoard) {
            await workspaceService.switchBoard(safeModeBoard.id);
            setCurrentBoardId(safeModeBoard.id);
          } else {
            // 使用时间戳生成唯一名称，避免名称冲突
            const timestamp = new Date()
              .toLocaleString('zh-CN', {
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })
              .replace(/\//g, '-');
            const board = await workspaceService.createBoard({
              name: `安全模式 ${timestamp}`,
              elements: [],
            });
            if (board) {
              await workspaceService.switchBoard(board.id);
              setCurrentBoardId(board.id);
            }
          }

          const safeModeData = { children: [] as PlaitElement[] };
          const safeModeBoardId =
            safeModeBoard?.id || currentBoardIdRef.current || 'safe-mode';
          updateLatestBoardData(safeModeBoardId, safeModeData, Date.now());
          setValue(safeModeData);
          isDataReadyRef.current = true;
          setIsDataReady(true);
          setIsLoading(false);
          crashRecoveryService.markLoadingComplete();

          // 安全模式成功加载后，清除安全模式标记（下次正常加载）
          crashRecoveryService.disableSafeMode();

          // 提示用户当前处于安全模式
          setTimeout(() => {
            MessagePlugin.warning({
              content:
                '当前处于安全模式，已创建空白画布。可从侧边栏切换到其他画布。',
              duration: 8000,
              closeBtn: true,
            });
          }, 500);
          return;
        }

        // Load current board data if available
        let currentBoard: Board | null = null;

        // 优先使用 URL 参数中的画布 ID
        const urlBoardId = getBoardIdFromUrl();
        const stateBoardId = workspaceService.getState().currentBoardId;

        // 确定要加载的画布 ID（优先级：URL 参数 > 上次状态）
        let targetBoardId: string | null = null;
        if (urlBoardId && workspaceService.getBoardMetadata(urlBoardId)) {
          targetBoardId = urlBoardId;
        } else if (
          stateBoardId &&
          workspaceService.getBoardMetadata(stateBoardId)
        ) {
          targetBoardId = stateBoardId;
        }

        // If has target board ID, load it via switchBoard (triggers lazy loading)
        if (targetBoardId) {
          currentBoard = await workspaceService.switchBoard(targetBoardId);
        } else if (workspaceService.hasBoards()) {
          // No valid board ID, select first available board
          const tree = workspaceService.getTree();
          const firstBoard = findFirstBoard(tree);
          if (firstBoard) {
            currentBoard = await workspaceService.switchBoard(firstBoard.id);
          }
        } else {
          // No boards exist, create default board
          const board = await workspaceService.createBoard({
            name: '我的画板1',
            elements: [],
          });

          if (board) {
            currentBoard = await workspaceService.switchBoard(board.id);
          }
        }
        // 更新 URL 参数和当前画布 ID
        if (currentBoard) {
          updateBoardIdInUrl(currentBoard.id, true); // 初始加载使用 replace
          setCurrentBoardId(currentBoard.id);
          // 持久化到 sessionStorage，确保标签页隔离
          workspaceService.persistCurrentBoardId(currentBoard.id);
          pendingPersistence.reset();
        }

        if (currentBoard) {
          const closeSnapshot = loadBoardCloseSnapshot();
          let initialData: BoardPersistencePayload = {
            children: currentBoard.elements || [],
            viewport: currentBoard.viewport,
            theme: currentBoard.theme,
          };

          if (
            closeSnapshot &&
            closeSnapshot.boardId === currentBoard.id &&
            closeSnapshot.updatedAt > currentBoard.updatedAt
          ) {
            initialData = {
              children: closeSnapshot.children,
              viewport: closeSnapshot.viewport,
              theme: closeSnapshot.theme,
            };
            currentBoard = {
              ...currentBoard,
              ...initialData,
              updatedAt: closeSnapshot.updatedAt,
            };
            const restoredBoardId = currentBoard.id;
            const restoreRevision = pendingPersistence.begin();
            void workspaceService
              .saveBoard(restoredBoardId, initialData)
              .then(() => {
                if (pendingPersistence.complete(restoreRevision)) clearBoardCloseSnapshot(restoredBoardId);
              })
              .catch((error: Error) => {
                console.warn(
                  '[App] Failed to rehydrate board from close snapshot:',
                  error
                );
              });
            MessagePlugin.warning({
              content: '检测到上次关闭前的未落盘画布，已自动恢复',
              duration: 5000,
              closeBtn: true,
            });
          } else if (
            closeSnapshot &&
            closeSnapshot.boardId &&
            !workspaceService.getBoardMetadata(closeSnapshot.boardId)
          ) {
            clearBoardCloseSnapshot(closeSnapshot.boardId);
          }

          updateLatestBoardData(
            currentBoard.id,
            initialData,
            currentBoard.updatedAt
          );

          // 先设置原始元素，让页面先渲染
          setValue(initialData);

          // 异步恢复视频 URL，不阻塞页面加载
          recoverVideoUrlsInElements(initialData.children)
            .then((recoveredElements) => {
              // 只有当有元素被恢复时才更新
              if (recoveredElements !== initialData.children) {
                const nextData = {
                  ...initialData,
                  children: recoveredElements,
                };
                updateLatestBoardData(currentBoard!.id, nextData, Date.now());
                setValue(nextData);
              }
            })
            .catch((error) => {
              console.error('[App] Video URL recovery failed:', error);
            });
        }

      } catch (error) {
        console.error('[App] Initialization failed:', error);
        setInitError(error instanceof Error ? error : new Error(String(error)));
      } finally {
        isDataReadyRef.current = true;
        setIsDataReady(true);
        setIsLoading(false);
        // 标记加载完成
        crashRecoveryService.markLoadingComplete();
      }
    };

    initialize();
  }, [updateLatestBoardData]);

  // Handle board switching
  const handleBoardSwitch = useCallback(
    async (board: Board, skipUrlUpdate: boolean = false) => {
      try {
        // 立即更新 URL 和 sessionStorage，确保刷新页面时能恢复到正确的画板
        // 必须在任何异步操作之前执行，避免刷新时丢失画板选择
        if (!skipUrlUpdate) {
          updateBoardIdInUrl(board.id);
          const workspaceService = WorkspaceService.getInstance();
          workspaceService.persistCurrentBoardId(board.id);
        }
        setCurrentBoardId(board.id);

        // 切换画布时重置脏标志，新画布的初始数据不需要保存
        localDirtyRef.current = false;
        pendingPersistence.reset();

        // 在设置 state 之前，预先恢复失效的视频 URL
        const elements = await recoverVideoUrlsInElements(board.elements || []);
        const nextData = {
          children: elements,
          viewport: board.viewport,
          theme: board.theme,
        };
        updateLatestBoardData(board.id, nextData, board.updatedAt);

        setValue(nextData);

        // 等待 React 更新完成后，手动触发画布边界更新
        // 使用 setTimeout 而不是 queueMicrotask，给 React 更多时间完成 DOM 更新
        setTimeout(() => {
          if (boardRef.current) {
            refreshBoardViewportBounds(boardRef.current).catch((error) => {
              console.warn('[App] Failed to refresh board bounds:', error);
            });
          }
        }, 0);
      } catch (error) {
        console.error('[App] Board switch failed:', error);
        MessagePlugin.error({
          content: `切换画板失败: ${
            error instanceof Error ? error.message : '未知错误'
          }`,
          duration: 5000,
          closeBtn: true,
        });
      }
    },
    [updateLatestBoardData]
  );

  // Handle browser back/forward navigation
  useEffect(() => {
    const handlePopState = async () => {
      if (isHandlingPopStateRef.current) {
        return;
      }

      isHandlingPopStateRef.current = true;

      try {
        const urlBoardId = getBoardIdFromUrl();

        // 如果 URL 中的画布 ID 与当前画布不同，则切换
        if (urlBoardId && urlBoardId !== currentBoardId) {
          const workspaceService = WorkspaceService.getInstance();
          const board = await workspaceService.switchBoard(urlBoardId);

          if (board) {
            // skipUrlUpdate: true 因为 URL 已被浏览器更新
            await handleBoardSwitch(board, true);
            // 但仍需持久化 currentBoardId 到 sessionStorage
            workspaceService.persistCurrentBoardId(board.id);
          }
        }
      } catch (error) {
        console.error('[App] Failed to handle browser navigation:', error);
      } finally {
        isHandlingPopStateRef.current = false;
      }
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [currentBoardId, handleBoardSwitch]);

  // Handle tab sync (when other tab modified data)
  const handleTabSyncNeeded = useCallback(async (): Promise<boolean> => {
    if (pendingPersistence.hasPending || isSyncingRef.current) return false;
    const workspaceService = WorkspaceService.getInstance();
    const syncBoardId = workspaceService.getState().currentBoardId;
    if (!syncBoardId) return false;
    const requestId = ++tabSyncRequestRef.current;
    const revision = pendingPersistence.currentRevision;
    const canApply = () =>
      tabSyncRequestRef.current === requestId &&
      pendingPersistence.currentRevision === revision &&
      !pendingPersistence.hasPending &&
      workspaceService.getState().currentBoardId === syncBoardId;
    let applied = false;

    try {
      let currentBoard = workspaceService.getCurrentBoard();

      // 如果画板未加载（getCurrentBoard 返回 null），先通过 switchBoard 加载
      if (!currentBoard) {
        const currentBoardId = workspaceService.getState().currentBoardId;
        if (!currentBoardId) {
          console.warn('[App] handleTabSyncNeeded: no current board ID');
          return false;
        }

        // 验证画板是否存在
        if (!workspaceService.getBoardMetadata(currentBoardId)) {
          console.warn(
            '[App] handleTabSyncNeeded: board not found',
            currentBoardId
          );
          return true;
        }

        try {
          // 加载画板完整数据
          currentBoard = await workspaceService.switchBoard(currentBoardId);
        } catch (error) {
          console.error(
            '[App] handleTabSyncNeeded: failed to load board',
            error
          );
          return false;
        }
      }

      // 使用 reloadBoard 强制从 IndexedDB 重新加载数据（而不是使用缓存）
      const updatedBoard = await workspaceService.reloadBoard(
        currentBoard.id,
        canApply
      );

      if (updatedBoard) {
        // 恢复视频 URL
        const elements = await recoverVideoUrlsInElements(
          updatedBoard.elements || []
        );
        if (!canApply()) return false;
        const nextData = {
          children: elements,
          viewport: updatedBoard.viewport,
          theme: updatedBoard.theme,
        };
        isSyncingRef.current = true;
        appliedSyncDataRef.current = nextData;
        applied = true;
        updateLatestBoardData(
          updatedBoard.id,
          nextData,
          updatedBoard.updatedAt
        );
        pendingPersistence.reset();

        // 更新 React 状态，触发重新渲染
        setValue(nextData);
        return true;
      }
      return false;
    } catch (error) {
      console.error('[App] Failed to sync board data:', error);
      // 如果同步失败，降级到刷新页面
      if (canApply()) {
        void safeReload();
        return true;
      }
      return false;
    } finally {
      // 延迟清除同步标志，等待 React 重渲染完成后 onChange 触发的保存被跳过
      // React 18 的批量更新可能在下一帧才执行，所以使用 setTimeout 确保足够延迟
      if (applied) {
        setTimeout(() => {
          if (tabSyncRequestRef.current !== requestId) return;
          isSyncingRef.current = false;
          appliedSyncDataRef.current = null;
        }, 100);
      }
    }
  }, [pendingPersistence, updateLatestBoardData]);

  // Handle board changes (auto-save)
  const handleBoardChange = useCallback(
    (data: BoardChangeData & { operations?: PlaitOperation[] }) => {
      // Selection is transient; viewport has its own debounced persistence path.
      // Keep empty/legacy batches and mixed content/theme edits on the save path.
      if (
        data.children === latestBoardDataRef.current?.children &&
        data.theme === latestBoardDataRef.current?.theme &&
        data.operations?.length &&
        data.operations.every(
          (operation) =>
            operation.type === 'set_selection' ||
            operation.type === 'set_viewport'
        )
      ) {
        return;
      }
      setValue(data);
      // 同步更新最新 viewport
      latestViewportRef.current = data.viewport;

      // 只在数据准备好之后才保存，避免在初始化时保存空数据
      // 使用 ref 而非 state，避免闭包捕获旧值（Wrapper 中 BOARD_TO_AFTER_CHANGE 不会因 onChange 变化而更新）
      if (!isDataReadyRef.current) {
        return;
      }

      // 仅跳过同步快照自身的回写，期间新插入的节点仍正常保存。
      if (
        isSyncingRef.current &&
        data.children === appliedSyncDataRef.current?.children
      ) {
        return;
      }

      // 标记本标签页有用户主动修改
      localDirtyRef.current = true;
      const persistenceRevision = pendingPersistence.begin();

      // Save to current board
      const workspaceService = WorkspaceService.getInstance();

      // 额外安全检查：确保当前画板已经完全加载
      const currentBoard = workspaceService.getCurrentBoard();
      if (!currentBoard) {
        console.warn(
          '[App] handleBoardChange: board not fully loaded, skipping save'
        );
        return;
      }

      if (viewportSaveTimerRef.current) {
        clearTimeout(viewportSaveTimerRef.current);
        viewportSaveTimerRef.current = null;
      }
      updateLatestBoardData(currentBoard.id, data);

      workspaceService
        .saveCurrentBoard(data)
        .then(() => {
          if (pendingPersistence.complete(persistenceRevision)) {
            clearBoardCloseSnapshot(currentBoard.id);
          }
          // 通知其他标签页数据已更新
          markTabSyncVersion(currentBoard.id);
        })
        .catch((err: Error) => {
          console.error('[App] Failed to save board:', err);
        });
    },
    [pendingPersistence, updateLatestBoardData]
  );

  // Handle viewport changes (pan/zoom) - 单独保存 viewport
  const handleViewportChange = useCallback(
    (viewport: Viewport) => {
      // 更新最新 viewport
      latestViewportRef.current = viewport;
      const latestSnapshot = latestBoardDataRef.current;
      if (latestSnapshot) {
        latestBoardDataRef.current = {
          ...latestSnapshot,
          viewport,
          updatedAt: Date.now(),
        };
      }

      // 同步快照的视口不回写，用户随后移动视口仍正常保存。
      if (
        isSyncingRef.current &&
        viewport === appliedSyncDataRef.current?.viewport
      ) {
        return;
      }

      if (!isDataReadyRef.current) return;
      const workspaceService = WorkspaceService.getInstance();
      const boardId = workspaceService.getCurrentBoard()?.id;
      if (!boardId) return;
      localDirtyRef.current = true;
      const persistenceRevision = pendingPersistence.begin();

      // 防抖保存
      if (viewportSaveTimerRef.current) {
        clearTimeout(viewportSaveTimerRef.current);
      }
      viewportSaveTimerRef.current = setTimeout(() => {
        viewportSaveTimerRef.current = null;
        // 再次检查同步状态
        if (
          isSyncingRef.current &&
          viewport === appliedSyncDataRef.current?.viewport
        ) {
          return;
        }

        const currentBoard = workspaceService.getCurrentBoard();
        if (currentBoard?.id === boardId) {
          // 只保存 viewport，不影响其他数据
          workspaceService
            .saveCurrentBoard({
              children: currentBoard.elements,
              viewport: viewport,
              theme: currentBoard.theme,
            })
            .then(() => {
              if (pendingPersistence.complete(persistenceRevision)) {
                clearBoardCloseSnapshot(currentBoard.id);
              }
              markTabSyncVersion(currentBoard.id);
            })
            .catch((err: Error) => {
              console.error('[App] Failed to save viewport:', err);
            });
        }
      }, VIEWPORT_SAVE_DEBOUNCE);
    },
    [pendingPersistence]
  );

  // 页面关闭/隐藏前保存当前画布快照，并尽量 flush 到 IndexedDB
  useEffect(() => {
    const flushBoardBeforeLeave = (
      reason: 'visibilitychange' | 'pagehide' | 'beforeunload'
    ) => {
      // 清除防抖定时器
      if (viewportSaveTimerRef.current) {
        clearTimeout(viewportSaveTimerRef.current);
        viewportSaveTimerRef.current = null;
      }

      // 同步期间不保存，防止旧数据覆盖
      if (isSyncingRef.current && !pendingPersistence.hasPending) {
        return;
      }

      const workspaceService = WorkspaceService.getInstance();
      const currentBoard = workspaceService.getCurrentBoard();
      const latestSnapshot = latestBoardDataRef.current;
      const viewport = latestViewportRef.current;
      const boardId = currentBoardIdRef.current;

      if (
        currentBoard &&
        boardId &&
        (!latestSnapshot || latestSnapshot.boardId !== boardId)
      ) {
        updateLatestBoardData(
          currentBoard.id,
          {
            children: currentBoard.elements,
            viewport: viewport ?? currentBoard.viewport,
            theme: currentBoard.theme,
          },
          Date.now()
        );
      }

      if (reason === 'visibilitychange' && !localDirtyRef.current) {
        return;
      }

      persistCloseSnapshot(reason);
    };

    const handleBeforeUnload = () => {
      flushBoardBeforeLeave('beforeunload');
    };

    // 页面隐藏时也保存（处理移动端和标签页切换）
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushBoardBeforeLeave('visibilitychange');
      }
    };

    const handlePageHide = () => {
      flushBoardBeforeLeave('pagehide');
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      // 清理定时器
      if (viewportSaveTimerRef.current) {
        clearTimeout(viewportSaveTimerRef.current);
      }
    };
  }, [persistCloseSnapshot, updateLatestBoardData]);

  // 处理安全模式选择
  const handleSafeModeChoice = useCallback((useSafeMode: boolean) => {
    setShowCrashDialog(false);
    if (useSafeMode) {
      crashRecoveryService.enableSafeMode();
    } else {
      crashRecoveryService.clearCrashState();
    }
    // 重新初始化
    setIsLoading(true);
    appInitialized = false;
    // 使用 setTimeout 确保状态更新后再触发 useEffect
    setTimeout(() => {
      void safeReload();
    }, 100);
  }, []);

  // 显示崩溃恢复对话框（统一使用 ErrorFallbackUI）
  if (showCrashDialog) {
    return (
      <ErrorFallbackUI
        variant="crash"
        crashCount={crashRecoveryService.getCrashCount()}
        memoryInfo={crashRecoveryService.getMemoryInfo()}
        onIgnore={() => handleSafeModeChoice(false)}
        onSafeModeReload={() => handleSafeModeChoice(true)}
        onGoToDebug={goToDebug}
      />
    );
  }

  // 初始化失败：展示错误 UI 而非白屏
  if (initError) {
    return (
      <ErrorFallbackUI
        variant="error"
        title="应用初始化失败"
        description="无法加载画板数据，可能是存储损坏或浏览器限制。"
        errorMessage={initError.message}
        errorStack={initError.stack}
        onExportLog={() => collectAndDownloadErrorLog(initError)}
        onSafeModeReload={safeModeReload}
        onGoToDebug={goToDebug}
      />
    );
  }

  if (isLoading) {
    return <CanvasEntryLoading target={isNewHome ? 'home' : experienceVersion} />;
  }

  return (
    <div className={`${isNewHome ? styles.experienceRoot : styles.canvasRoot} ${compactScreen ? styles.compactRoot : ''}`}
      onPointerOverCapture={preloadIntent} onFocusCapture={preloadIntent}
      onClickCapture={(event) => {
        if (!(event.target instanceof Element)) return;
        const target = event.target.closest<HTMLElement>('[data-canvas-entry]')?.dataset.canvasEntry;
        if (!isNewHome && target === experienceVersion) cancel();
      }}>
      {isNewHome && (
        <Suspense fallback={<CanvasEntryLoading target="home" />}>
          <NewExperienceHome
            onShown={markWorkbenchHomeSeen}
            currentBoardId={currentBoardId}
            hasCanvasContent={value.children.length > 0}
            canvasType={experienceVersion}
            onSelectCanvas={(version) => { cancel(); setExperienceVersion(version); }}
            onPreloadCanvas={preloadCanvasEntry}
            onOpenCanvas={() => switchExperience(experienceVersion)}
            onOpenSettings={() => setShowHomeSettings(true)}
          />
        </Suspense>
      )}
      {showHomeSettings && <Suspense fallback={<div className={styles.transitionNotice} role="status">正在加载配置...</div>}><NewExperienceSettingsOverlay initialView="providers" onClose={() => setShowHomeSettings(false)} /></Suspense>}
      {isNewExperience && !isNewHome ? <Suspense fallback={<CanvasEntryLoading target="new" />}>
        <NewCanvasHost boardId={currentBoardId} onLegacy={() => switchExperience('legacy')}
          onProviderSettings={() => setShowHomeSettings(true)} />
      </Suspense> : !isNewExperience && !isNewHome && <div
        style={{
          position: 'absolute',
          inset: 0,
        }}
      >
        <Suspense fallback={<CanvasEntryLoading target="legacy" />}>
          <Drawnix
            canvasLayout="workbench"
            onSwitchToLegacy={() => switchExperience('new')}
            onOpenWorkflowMode={() => switchExperience('new')}
            value={value.children}
            viewport={value.viewport}
            theme={value.theme}
            onChange={handleBoardChange}
            onViewportChange={handleViewportChange}
            onBoardSwitch={handleBoardSwitch}
            onTabSyncNeeded={handleTabSyncNeeded}
            isDataReady={isDataReady}
            currentBoardId={currentBoardId}
            afterInit={(board) => {
              // 保存 board 引用，用于手动触发边界更新
              boardRef.current = board;

              (
                window as unknown as {
                  __drawnix__web__console: (value: string) => void;
                }
              )['__drawnix__web__console'] = (value: string) => {
                addDebugLog(board, value);
              };
            }}
          />
        </Suspense>
      </div>}
      {(pending || failed) && <div className={styles.transitionNotice} data-testid="entry-transition" role={failed ? 'alert' : 'status'} aria-live="polite">
        {pending && <LoaderCircle size={16} className={styles.loadingIndicator} aria-hidden="true" />}
        <span>{failed ? `${entryNames[failed]}加载失败` : `正在打开${entryNames[pending!]}...`}</span>
        {failed && <button type="button" title="刷新页面重试" aria-label="刷新页面重试" onClick={() => { void safeReload(); }}><RefreshCw size={16} /></button>}
        <button type="button" title="取消切换" aria-label="取消切换" onClick={cancel}><X size={16} /></button>
      </div>}
    </div>
  );
}

const addDebugLog = async (board: PlaitBoard, value: string) => {
  const { PlaitBoard } = await import('@plait/core');
  const container = PlaitBoard.getBoardContainer(board).closest(
    '.drawnix'
  ) as HTMLElement | null;
  if (!container) {
    return;
  }
  let consoleContainer = container.querySelector('.drawnix-console');
  if (!consoleContainer) {
    consoleContainer = document.createElement('div');
    consoleContainer.classList.add('drawnix-console');
    container.append(consoleContainer);
  }
  const div = document.createElement('div');
  div.innerHTML = value;
  consoleContainer.append(div);
};

/**
 * 迁移元素数组中的视频 URL 格式
 * 新格式 (/__aitu_cache__/video/...) 是稳定的，由 Service Worker 直接从 Cache API 返回
 * 旧格式 (blob:...#merged-video-xxx) 需要迁移到新格式
 */
async function recoverVideoUrlsInElements(
  elements: PlaitElement[]
): Promise<PlaitElement[]> {
  return elements.map((element) => {
    const url = (element as any).url as string | undefined;

    // 新格式：稳定 URL，无需处理
    if (url?.startsWith('/__aitu_cache__/video/')) {
      return element;
    }

    // 旧格式：blob URL + #merged-video-xxx
    // 提取 taskId，转换为新格式
    if (url?.startsWith('blob:') && url.includes('#merged-video-')) {
      const hashIndex = url.indexOf('#merged-video-');
      if (hashIndex !== -1) {
        const afterHash = url.substring(hashIndex + 1);
        const nextHashIndex = afterHash.indexOf('#', 1);
        const taskId =
          nextHashIndex > 0 ? afterHash.substring(0, nextHashIndex) : afterHash;

        // 转换为新格式的稳定 URL（带 .mp4 后缀）
        const newUrl = `/__aitu_cache__/video/${taskId}.mp4`;
        // console.log(`[App] Migrating video URL: ${taskId}`);
        return { ...element, url: newUrl };
      }
    }

    return element;
  });
}

/**
 * 从树结构中找到第一个画板
 */
function findFirstBoard(nodes: TreeNode[]): Board | null {
  for (const node of nodes) {
    if (node.type === 'board') {
      return node.data;
    }
    if (node.type === 'folder' && node.children) {
      const board = findFirstBoard(node.children);
      if (board) return board;
    }
  }
  return null;
}

export default App;

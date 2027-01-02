import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CopyPlus,
  FilePlus2,
  FileText,
  FolderInput,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { Modal } from '../../components/common/Modal';
import { WbSelect } from '../../components/common/WbSelect';
import { ALL_KNOWLEDGE_FOLDERS, KnowledgeFolders, KnowledgeMoveDialog, knowledgeFolderSelection, matchesKnowledgeFolder, rebaseKnowledgePath, startKnowledgeDocumentDrag } from '../../components/common/KnowledgeFolders';
import { NOTE_TEMPLATES, type NoteTemplate } from '../../core/templates';
import { isImeComposing } from '../../core/ime';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import type { BacklinkItem, DiagramMeta, NoteDetail, NoteMeta } from '../../types/workbench';
import { extractHeadings, extractOutgoingLinks, type ParsedWikiLink } from './markdownCodec';
import { MarkdownEditor } from './MarkdownEditor';
import { OutlineBacklinksPanel } from './OutlineBacklinksPanel';

interface NoteConflictState {
  path: string;
  localTitle: string;
  localTagsStr: string;
  localContent: string;
  localPinned: boolean;
  diskNote: NoteDetail;
}

interface PendingNoteSave {
  path: string;
  title: string;
  tagsStr: string;
  content: string;
  pinned?: boolean;
  seq: number;
}

interface DiffSideRow {
  key: string;
  lineNo: number | null;
  text: string;
  changed: boolean;
  empty?: boolean;
}

function buildFallbackSideBySideDiff(localLines: string[], diskLines: string[]): {
  localMarked: DiffSideRow[];
  diskMarked: DiffSideRow[];
} {
  const diskSet = new Set(diskLines.map((l) => l.trim()));
  const localSet = new Set(localLines.map((l) => l.trim()));
  return {
    localMarked: localLines.map((line, i) => ({
      key: `l-${i}`,
      lineNo: i + 1,
      text: line,
      changed: line !== (diskLines[i] ?? '') && !diskSet.has(line.trim()),
    })),
    diskMarked: diskLines.map((line, i) => ({
      key: `d-${i}`,
      lineNo: i + 1,
      text: line,
      changed: line !== (localLines[i] ?? '') && !localSet.has(line.trim()),
    })),
  };
}

function buildSideBySideDiff(localText: string, diskText: string): {
  localMarked: DiffSideRow[];
  diskMarked: DiffSideRow[];
} {
  const localLines = localText.split(/\r?\n/);
  const diskLines = diskText.split(/\r?\n/);

  if (localLines.length > 1500 || diskLines.length > 1500) {
    return buildFallbackSideBySideDiff(localLines, diskLines);
  }

  // Trim identical prefix and suffix to keep DP matrix tiny on typical edits
  let prefix = 0;
  const minLen = Math.min(localLines.length, diskLines.length);
  while (prefix < minLen && localLines[prefix] === diskLines[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < localLines.length - prefix &&
    suffix < diskLines.length - prefix &&
    localLines[localLines.length - 1 - suffix] === diskLines[diskLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const midA = localLines.slice(prefix, localLines.length - suffix);
  const midB = diskLines.slice(prefix, diskLines.length - suffix);
  const m = midA.length;
  const n = midB.length;

  if (m * n > 1_500_000) {
    return buildFallbackSideBySideDiff(localLines, diskLines);
  }

  const localMarked: DiffSideRow[] = [];
  const diskMarked: DiffSideRow[] = [];
  let rowSeq = 0;

  for (let i = 0; i < prefix; i++) {
    localMarked.push({ key: `l-${rowSeq}`, lineNo: i + 1, text: localLines[i], changed: false });
    diskMarked.push({ key: `d-${rowSeq}`, lineNo: i + 1, text: diskLines[i], changed: false });
    rowSeq++;
  }

  // Classic line-level LCS DP table
  const cols = n + 1;
  const dp = new Int32Array((m + 1) * cols);
  for (let i = m - 1; i >= 0; i--) {
    const rowOff = i * cols;
    const nextRowOff = (i + 1) * cols;
    for (let j = n - 1; j >= 0; j--) {
      if (midA[i] === midB[j]) {
        dp[rowOff + j] = dp[nextRowOff + j + 1] + 1;
      } else {
        const down = dp[nextRowOff + j];
        const right = dp[rowOff + j + 1];
        dp[rowOff + j] = down >= right ? down : right;
      }
    }
  }

  type Op = { type: 'eq' | 'del' | 'ins'; aIdx?: number; bIdx?: number };
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (midA[i] === midB[j]) {
      ops.push({ type: 'eq', aIdx: i, bIdx: j });
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
      ops.push({ type: 'del', aIdx: i });
      i++;
    } else {
      ops.push({ type: 'ins', bIdx: j });
      j++;
    }
  }
  while (i < m) {
    ops.push({ type: 'del', aIdx: i++ });
  }
  while (j < n) {
    ops.push({ type: 'ins', bIdx: j++ });
  }

  // Pair contiguous del/ins hunks side-by-side cleanly
  let idx = 0;
  while (idx < ops.length) {
    const op = ops[idx];
    if (op.type === 'eq') {
      const aNo = prefix + (op.aIdx ?? 0) + 1;
      const bNo = prefix + (op.bIdx ?? 0) + 1;
      localMarked.push({ key: `l-${rowSeq}`, lineNo: aNo, text: midA[op.aIdx ?? 0], changed: false });
      diskMarked.push({ key: `d-${rowSeq}`, lineNo: bNo, text: midB[op.bIdx ?? 0], changed: false });
      rowSeq++;
      idx++;
      continue;
    }

    const dels: number[] = [];
    const ins: number[] = [];
    while (idx < ops.length && ops[idx].type !== 'eq') {
      if (ops[idx].type === 'del') dels.push(ops[idx].aIdx ?? 0);
      else ins.push(ops[idx].bIdx ?? 0);
      idx++;
    }
    const hunkLen = Math.max(dels.length, ins.length);
    for (let k = 0; k < hunkLen; k++) {
      if (k < dels.length) {
        localMarked.push({
          key: `l-${rowSeq}`,
          lineNo: prefix + dels[k] + 1,
          text: midA[dels[k]],
          changed: true,
        });
      } else {
        localMarked.push({ key: `l-${rowSeq}`, lineNo: null, text: '', changed: false, empty: true });
      }
      if (k < ins.length) {
        diskMarked.push({
          key: `d-${rowSeq}`,
          lineNo: prefix + ins[k] + 1,
          text: midB[ins[k]],
          changed: true,
        });
      } else {
        diskMarked.push({ key: `d-${rowSeq}`, lineNo: null, text: '', changed: false, empty: true });
      }
      rowSeq++;
    }
  }

  for (let s = 0; s < suffix; s++) {
    const aIdx = localLines.length - suffix + s;
    const bIdx = diskLines.length - suffix + s;
    localMarked.push({ key: `l-${rowSeq}`, lineNo: aIdx + 1, text: localLines[aIdx], changed: false });
    diskMarked.push({ key: `d-${rowSeq}`, lineNo: bIdx + 1, text: diskLines[bIdx], changed: false });
    rowSeq++;
  }

  return { localMarked, diskMarked };
}

function parseTagsInput(tagsStr: string): string[] {
  return tagsStr
    .split(/[,，]/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export const NotesView: React.FC = () => {
  const pendingNavigation = useAppStore((s) => s.pendingNavigation);
  const consumePendingNavigation = useAppStore((s) => s.consumePendingNavigation);
  const navigateTo = useAppStore((s) => s.navigateTo);
  const pushToast = useAppStore((s) => s.pushToast);
  const notesVersion = useDataStore((s) => s.notesVersion);
  const diagramsVersion = useDataStore((s) => s.diagramsVersion);
  const bumpNotes = useDataStore((s) => s.bumpNotes);

  const [notes, setNotes] = useState<NoteMeta[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [diagrams, setDiagrams] = useState<DiagramMeta[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>('__ALL__');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');

  const [activeNote, setActiveNote] = useState<NoteDetail | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'unsaved' | 'conflict'>('saved');
  const [editorReloadSeq, setEditorReloadSeq] = useState(0);
  const [backlinks, setBacklinks] = useState<BacklinkItem[]>([]);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [scrollSignal, setScrollSignal] = useState<{ text: string; index: number; seq: number } | null>(null);

  const [newNoteModalOpen, setNewNoteModalOpen] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteFolder, setNewNoteFolder] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<NoteTemplate>(NOTE_TEMPLATES[1]);
  const [moveNoteOpen, setMoveNoteOpen] = useState(false);
  const [pathMutationBusy, setPathMutationBusy] = useState(false);
  const pathMutationRef = useRef(false);
  const [deleteConfirmNote, setDeleteConfirmNote] = useState<NoteDetail | null>(null);
  const [conflictState, setConflictState] = useState<NoteConflictState | null>(null);
  const [resolvingConflict, setResolvingConflict] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<PendingNoteSave | null>(null);
  const activeNotePathRef = useRef<string | null>(null);
  const activeNotePinnedRef = useRef<boolean>(false);
  const baseHashRef = useRef<string | undefined>(undefined);
  const deletedPathsRef = useRef<Set<string>>(new Set());
  const openSeqRef = useRef(0);
  const saveSeqRef = useRef(0);
  const creatingRef = useRef(false);
  const saveInFlightRef = useRef<Promise<'ok' | 'conflict' | 'skipped' | 'error'> | null>(null);

  useEffect(() => {
    activeNotePathRef.current = activeNote?.path ?? null;
    activeNotePinnedRef.current = Boolean(activeNote?.pinned);
  }, [activeNote]);

  const loadList = useCallback(async () => {
    const [noteList, folderList, diagList] = await Promise.all([
      window.workbenchAPI.notes.list(),
      window.workbenchAPI.notes.listFolders(),
      window.workbenchAPI.diagrams.list(),
    ]);
    setNotes(noteList);
    setFolders(folderList);
    setDiagrams(diagList);
    return noteList;
  }, []);

  const executeSave = useCallback(
    async (payload: PendingNoteSave): Promise<'ok' | 'conflict' | 'skipped' | 'error'> => {
      if (deletedPathsRef.current.has(payload.path)) {
        return 'skipped';
      }
      const isCurrent = activeNotePathRef.current === payload.path;
      if (isCurrent) setSaveState('saving');
      try {
        const tags = parseTagsInput(payload.tagsStr);
        const saved = await window.workbenchAPI.notes.save({
          path: payload.path,
          title: payload.title.trim() || '未命名笔记',
          tags,
          pinned: payload.pinned,
          content: payload.content,
          baseHash: isCurrent ? baseHashRef.current : undefined,
        });

        if (saved.conflict && saved.diskNote) {
          if (activeNotePathRef.current === payload.path && !deletedPathsRef.current.has(payload.path)) {
            setSaveState('conflict');
            setConflictState({
              path: payload.path,
              localTitle: payload.title.trim() || '未命名笔记',
              localTagsStr: payload.tagsStr,
              localContent: payload.content,
              localPinned: Boolean(payload.pinned),
              diskNote: saved.diskNote,
            });
          }
          return 'conflict';
        }

        if (activeNotePathRef.current === payload.path && !deletedPathsRef.current.has(payload.path)) {
          baseHashRef.current = saved.contentHash;
          const hasNewerEdits =
            saveSeqRef.current !== payload.seq || pendingSaveRef.current !== null;
          setActiveNote((prev) => {
            if (!prev || prev.path !== payload.path) return prev;
            return {
              ...saved,
              pinned: hasNewerEdits ? activeNotePinnedRef.current : saved.pinned,
            };
          });
          if (!hasNewerEdits) {
            setSaveState('saved');
          } else {
            setSaveState('unsaved');
          }
        }
        void loadList();
        return 'ok';
      } catch (err) {
        if (activeNotePathRef.current === payload.path && !deletedPathsRef.current.has(payload.path)) {
          setSaveState('unsaved');
        }
        pushToast(`保存失败: ${String(err)}`, 'error');
        return 'error';
      }
    },
    [loadList, pushToast]
  );

  // Serialize note writes so a document cannot move while a previous save is in flight.
  const queueSave = useCallback((payload: PendingNoteSave) => {
    const previous = saveInFlightRef.current;
    const next = previous
      ? previous.then(() => executeSave(payload))
      : executeSave(payload);
    saveInFlightRef.current = next;
    void next.finally(() => {
      if (saveInFlightRef.current === next) saveInFlightRef.current = null;
    });
    return next;
  }, [executeSave]);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (pending) return queueSave(pending);
    return saveInFlightRef.current ?? 'ok' as const;
  }, [queueSave]);

  const flushPendingSaveRef = useRef(flushPendingSave);
  flushPendingSaveRef.current = flushPendingSave;

  useEffect(() => {
    const onBeforeUnload = () => {
      void flushPendingSaveRef.current();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      void flushPendingSaveRef.current();
    };
  }, []);

  const openNote = useCallback(
    async (relPath: string) => {
      if (pathMutationRef.current) return;
      await flushPendingSave();
      if (pathMutationRef.current) return;
      const mySeq = ++openSeqRef.current;
      try {
        const detail = await window.workbenchAPI.notes.get(relPath);
        if (openSeqRef.current !== mySeq) return;
        deletedPathsRef.current.delete(detail.path);
        activeNotePathRef.current = detail.path;
        activeNotePinnedRef.current = detail.pinned;
        baseHashRef.current = detail.contentHash;
        setConflictState(null);
        setActiveNote(detail);
        setDraftTitle(detail.title);
        setDraftTags(detail.tags.join(', '));
        setDraftContent(detail.content);
        setSaveState('saved');
        setEditorReloadSeq((s) => s + 1);
        const bl = await window.workbenchAPI.notes.getBacklinks(detail.path, detail.title);
        if (openSeqRef.current === mySeq && activeNotePathRef.current === detail.path) {
          setBacklinks(bl);
        }
      } catch (err) {
        if (openSeqRef.current === mySeq) {
          pushToast(`无法打开笔记: ${String(err)}`, 'error');
        }
      }
    },
    [flushPendingSave, pushToast]
  );

  // Consume Ctrl+K / cross-module navigation even while already in Notes
  useEffect(() => {
    if (pendingNavigation?.module !== 'notes') return;
    const nav = consumePendingNavigation();
    if (!nav) return;
    if (nav.notePath) {
      void openNote(nav.notePath);
    } else if (nav.action === 'new-note') {
      setNewNoteFolder(activeFolder === ALL_KNOWLEDGE_FOLDERS ? '' : activeFolder);
      setNewNoteModalOpen(true);
    }
  }, [pendingNavigation, consumePendingNavigation, openNote, activeFolder]);

  useEffect(() => {
    loadList().then((list) => {
      if (useAppStore.getState().pendingNavigation?.module === 'notes') {
        return;
      }
      if (!activeNotePathRef.current && list.length > 0) {
        void openNote(list[0].path);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesVersion, diagramsVersion]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      for (const t of n.tags) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return notes.filter((n) => {
      if (activeTag && !n.tags.includes(activeTag)) return false;
      if (!matchesKnowledgeFolder(n.folder, activeFolder)) return false;
      if (q) {
        return (
          n.title.toLowerCase().includes(q) ||
          n.excerpt.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [notes, activeFolder, activeTag, searchText]);

  const scheduleSave = useCallback(
    (relPath: string, title: string, tagsStr: string, content: string, pinned?: boolean) => {
      const seq = ++saveSeqRef.current;
      const payload: PendingNoteSave = { path: relPath, title, tagsStr, content, pinned, seq };
      pendingSaveRef.current = payload;
      setSaveState('unsaved');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        if (pendingSaveRef.current?.seq !== seq) return;
        pendingSaveRef.current = null;
        if (deletedPathsRef.current.has(relPath) || activeNotePathRef.current !== relPath) {
          return;
        }
        void queueSave(payload);
      }, 450);
    },
    [queueSave]
  );

  const handleResolveConflict = async (mode: 'keep-local' | 'use-disk' | 'save-copy') => {
    if (!conflictState || resolvingConflict) return;
    setResolvingConflict(true);
    try {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingSaveRef.current = null;

      const tags = parseTagsInput(conflictState.localTagsStr);

      if (mode === 'use-disk') {
        const disk = conflictState.diskNote;
        baseHashRef.current = disk.contentHash;
        activeNotePinnedRef.current = disk.pinned;
        setActiveNote(disk);
        setDraftTitle(disk.title);
        setDraftTags(disk.tags.join(', '));
        setDraftContent(disk.content);
        setSaveState('saved');
        setConflictState(null);
        setEditorReloadSeq((s) => s + 1);
        void loadList();
        pushToast('已切换为磁盘最新版本', 'info');
        return;
      }

      if (mode === 'save-copy') {
        const copy = await window.workbenchAPI.notes.save({
          path: conflictState.path,
          title: conflictState.localTitle,
          tags,
          pinned: false,
          content: conflictState.localContent,
          saveAsConflictCopy: true,
        });
        const disk = conflictState.diskNote;
        baseHashRef.current = disk.contentHash;
        activeNotePinnedRef.current = disk.pinned;
        setActiveNote(disk);
        setDraftTitle(disk.title);
        setDraftTags(disk.tags.join(', '));
        setDraftContent(disk.content);
        setSaveState('saved');
        setConflictState(null);
        setEditorReloadSeq((s) => s + 1);
        await loadList();
        bumpNotes();
        pushToast(`已另存冲突副本「${copy.title}」`, 'success');
        return;
      }

      const saved = await window.workbenchAPI.notes.save({
        path: conflictState.path,
        title: conflictState.localTitle,
        tags,
        pinned: conflictState.localPinned,
        content: conflictState.localContent,
        forceOverwrite: true,
      });
      baseHashRef.current = saved.contentHash;
      activeNotePinnedRef.current = saved.pinned;
      setActiveNote(saved);
      setSaveState('saved');
      setConflictState(null);
      void loadList();
      pushToast('已使用当前编辑版本覆盖保存', 'success');
    } catch (err) {
      pushToast(`冲突处理失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setResolvingConflict(false);
    }
  };

  const conflictDiff = useMemo(() => {
    if (!conflictState) return null;
    return buildSideBySideDiff(conflictState.localContent, conflictState.diskNote.content);
  }, [conflictState]);

  const conflictMetaDiffs = useMemo(() => {
    if (!conflictState) return [];
    const diffs: Array<{ field: string; local: string; disk: string }> = [];
    if (conflictState.localTitle !== conflictState.diskNote.title) {
      diffs.push({ field: '标题', local: conflictState.localTitle, disk: conflictState.diskNote.title });
    }
    const localTags = parseTagsInput(conflictState.localTagsStr).join(', ');
    const diskTags = conflictState.diskNote.tags.join(', ');
    if (localTags !== diskTags) {
      diffs.push({ field: '标签', local: localTags || '无', disk: diskTags || '无' });
    }
    if (conflictState.localPinned !== Boolean(conflictState.diskNote.pinned)) {
      diffs.push({
        field: '置顶',
        local: conflictState.localPinned ? '已置顶' : '未置顶',
        disk: conflictState.diskNote.pinned ? '已置顶' : '未置顶',
      });
    }
    return diffs;
  }, [conflictState]);

  const headings = useMemo(() => extractHeadings(draftContent), [draftContent]);
  const outgoingLinks = useMemo(() => extractOutgoingLinks(draftContent), [draftContent]);

  const handleNavigateLink = async (link: ParsedWikiLink) => {
    if (link.kind === 'mindmap') {
      await flushPendingSave();
      navigateTo({ module: 'mindmap', diagramId: link.id });
      return;
    }
    if (link.kind === 'flowchart') {
      await flushPendingSave();
      navigateTo({ module: 'flowchart', diagramId: link.id });
      return;
    }
    const cleanTarget = link.target.trim();
    if (!cleanTarget) return;

    const targetRawLower = cleanTarget.toLowerCase();
    const targetNoExtLower = targetRawLower.replace(/\.md$/i, '');
    const matched = notes.find((n) => {
      const baseNoExt = (n.path.split('/').pop() || '').replace(/\.md$/i, '').toLowerCase();
      return (
        n.title.trim().toLowerCase() === targetNoExtLower ||
        n.path.toLowerCase() === targetRawLower ||
        n.path.replace(/\.md$/i, '').toLowerCase() === targetNoExtLower ||
        baseNoExt === targetNoExtLower
      );
    });
    if (matched) {
      await openNote(matched.path);
    } else {
      try {
        await flushPendingSave();
        const created = await window.workbenchAPI.notes.create({
          title: cleanTarget,
          content: `# ${cleanTarget}\n\n`,
          tags: [],
        });
        await loadList();
        bumpNotes();
        await openNote(created.path);
        pushToast(`已创建并跳转到新笔记「${cleanTarget}」`, 'success');
      } catch (err) {
        pushToast(`创建链接笔记失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    }
  };

  const handleCreateNote = async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    try {
      await flushPendingSave();
      const title = newNoteTitle.trim() || selectedTemplate.name;
      const folder = newNoteFolder.trim();
      const content = selectedTemplate.content
        ? `# ${title}\n\n${selectedTemplate.content}`
        : `# ${title}\n\n`;
      const created = await window.workbenchAPI.notes.create({
        title,
        folder,
        tags: selectedTemplate.defaultTags,
        content,
      });
      setNewNoteModalOpen(false);
      setNewNoteTitle('');
      setActiveFolder(knowledgeFolderSelection(created.folder));
      setActiveTag(null);
      setSearchText('');
      await loadList();
      await openNote(created.path);
      bumpNotes();
      pushToast(`已创建「${created.title}」`, 'success');
    } catch (err) {
      pushToast(`创建笔记失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      creatingRef.current = false;
    }
  };

  const handleCreateFolder = async (folder: string) => {
    const created = await window.workbenchAPI.notes.createFolder(folder);
    await loadList();
    setActiveFolder(created);
    setActiveTag(null);
    setSearchText('');
    pushToast('已新建文件夹', 'success');
  };

  const handleDeleteFolder = async (folder: string) => {
    await window.workbenchAPI.notes.deleteFolder(folder);
    if (activeFolder === folder) setActiveFolder(ALL_KNOWLEDGE_FOLDERS);
    await loadList();
    pushToast('已删除文件夹', 'success');
  };

  // A path mutation must never race a pending write to the old path. The view
  // is briefly inert while the edit buffer is flushed and filesystem IPC runs.
  const withNotePathMutation = async <T,>(operation: () => Promise<T>): Promise<T> => {
    if (pathMutationRef.current) throw new Error('正在更新文件路径，请稍后再试');
    pathMutationRef.current = true;
    setPathMutationBusy(true);
    try {
      if (conflictState) throw new Error('请先解决笔记保存问题');
      // Invalidate any already-started open operation before changing paths.
      ++openSeqRef.current;
      const hadPending = pendingSaveRef.current !== null;
      const result = await flushPendingSave();
      if (result !== 'ok') throw new Error('请先解决笔记保存问题');
      // Retry an earlier failed write even when there is no timer left to flush.
      if (activeNote && saveState === 'unsaved' && !hadPending) {
        const saved = await queueSave({ path: activeNote.path, title: draftTitle, tagsStr: draftTags,
          content: draftContent, pinned: activeNotePinnedRef.current, seq: ++saveSeqRef.current });
        if (saved !== 'ok') throw new Error('请先解决笔记保存问题');
      }
      // An editor blur may have scheduled one final write as the view became inert.
      while (pendingSaveRef.current || saveInFlightRef.current) {
        if (await flushPendingSave() !== 'ok') throw new Error('请先解决笔记保存问题');
      }
      return await operation();
    } finally {
      pathMutationRef.current = false;
      setPathMutationBusy(false);
    }
  };

  const updateCurrentNotePath = (oldPath: string, newPath: string, folder: string, detail?: NoteDetail) => {
    if (oldPath === newPath || activeNotePathRef.current !== oldPath) return;
    deletedPathsRef.current.add(oldPath);
    deletedPathsRef.current.delete(newPath);
    activeNotePathRef.current = newPath;
    if (detail) baseHashRef.current = detail.contentHash;
    // Keep existing drafts and editor contents; only update document identity.
    setActiveNote((previous) => previous?.path === oldPath
      ? (detail ?? { ...previous, path: newPath, folder }) : previous);
    setBacklinks([]);
    void window.workbenchAPI.notes.getBacklinks(newPath, detail?.title ?? draftTitle).then((links) => {
      if (activeNotePathRef.current === newPath) setBacklinks(links);
    }).catch(() => {});
  };

  const handleRenameFolder = (folder: string, name: string) => withNotePathMutation(async () => {
    const renamed = await window.workbenchAPI.notes.renameFolder(folder, name);
    const currentPath = activeNotePathRef.current;
    if (currentPath) {
      const newPath = rebaseKnowledgePath(currentPath, folder, renamed);
      updateCurrentNotePath(currentPath, newPath, newPath.slice(0, newPath.lastIndexOf('/')));
    }
    setActiveFolder((current) => rebaseKnowledgePath(current, folder, renamed));
    await loadList();
    bumpNotes();
    useDataStore.getState().bumpTodos();
    pushToast('已重命名文件夹', 'success');
    return renamed;
  });

  const handleMoveDocument = (oldPath: string, folder: string) => withNotePathMutation(async () => {
    const note = notes.find((entry) => entry.path === oldPath);
    if (!note) throw new Error('笔记不存在');
    if (note.folder === folder) return;
    const moved = await window.workbenchAPI.notes.move(oldPath, folder);
    updateCurrentNotePath(oldPath, moved.path, moved.folder, moved);
    await loadList();
    setActiveFolder(knowledgeFolderSelection(moved.folder));
    setActiveTag(null);
    setSearchText('');
    bumpNotes();
    useDataStore.getState().bumpTodos();
    pushToast('已移动笔记', 'success');
  });

  const handleMoveNote = async (folder: string) => {
    if (activeNote) await handleMoveDocument(activeNote.path, folder);
  };

  const handleConfirmDeleteNote = async () => {
    const targetNote = deleteConfirmNote;
    if (!targetNote) return;
    setDeleteConfirmNote(null);

    const targetPath = targetNote.path;
    const targetTitle = targetNote.title;
    const prevBaseHash = baseHashRef.current;

    deletedPathsRef.current.add(targetPath);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingSaveRef.current?.path === targetPath) {
      pendingSaveRef.current = null;
    }
    activeNotePathRef.current = null;
    setActiveNote(null);
    setConflictState(null);

    try {
      if (saveInFlightRef.current) {
        try {
          await saveInFlightRef.current;
        } catch {
          // ignore in-flight save error before deletion
        }
      }
      await window.workbenchAPI.notes.remove(targetPath);
      pushToast(`已删除「${targetTitle}」`, 'info');
      const next = await loadList();
      if (next.length > 0) void openNote(next[0].path);
      bumpNotes();
    } catch (err) {
      deletedPathsRef.current.delete(targetPath);
      activeNotePathRef.current = targetNote.path;
      activeNotePinnedRef.current = targetNote.pinned;
      baseHashRef.current = prevBaseHash;
      setActiveNote(targetNote);
      setDraftTitle(targetNote.title);
      setDraftTags(targetNote.tags.join(', '));
      setDraftContent(targetNote.content);
      setEditorReloadSeq((s) => s + 1);
      pushToast(`删除失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const saveStatusLabel =
    saveState === 'saving'
      ? '正在保存…'
      : saveState === 'unsaved'
        ? '待保存…'
        : saveState === 'conflict'
          ? '存在冲突，未保存'
          : '已本地保存';

  return (
    <div className="h-full flex overflow-hidden" inert={pathMutationBusy}>
      {/* Left Sidebar: Folders, Tags & Note List */}
      <aside className="w-[260px] shrink-0 border-r border-border bg-sidebar flex flex-col overflow-hidden">
        <div className="p-3 border-b border-border space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setNewNoteFolder(activeFolder === ALL_KNOWLEDGE_FOLDERS ? '' : activeFolder);
                setNewNoteModalOpen(true);
              }}
              className="wb-btn-primary flex-1 text-xs py-1.5"
            >
              <FilePlus2 className="w-3.5 h-3.5" /> 新建笔记
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-txt-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="筛选笔记…"
              className="wb-input text-xs py-1.5 pl-8"
            />
          </div>
        </div>

        {/* Folders & Tags */}
        <div className="px-2.5 py-2 border-b border-border max-h-[190px] overflow-y-auto space-y-0.5">
          <KnowledgeFolders
            scope="notes"
            folders={folders}
            documentFolders={notes.map((n) => n.folder)}
            activeFolder={activeFolder}
            allLabel="全部笔记"
            onSelect={(folder) => { setActiveFolder(folder); setActiveTag(null); }}
            onCreate={handleCreateFolder}
            onDelete={handleDeleteFolder}
            onRename={handleRenameFolder}
            onMoveDocument={handleMoveDocument}
          />

          {allTags.length > 0 && (
            <div className="pt-2 flex flex-wrap gap-1 px-1">
              {allTags.slice(0, 10).map(([tag]) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTag((cur) => (cur === tag ? null : tag))}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] transition ${
                    activeTag === tag
                      ? 'bg-primary text-white'
                      : 'bg-elevated text-txt-muted hover:text-txt'
                  }`}
                >
                  <Tag className="w-2.5 h-2.5" />
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Note list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredNotes.length === 0 ? (
            <div className="text-xs text-txt-muted text-center py-8">没有匹配的笔记</div>
          ) : (
            filteredNotes.map((n) => {
              const selected = activeNote?.path === n.path;
              return (
                <button
                  key={n.path}
                  type="button"
                  onClick={() => openNote(n.path)}
                  draggable
                  title={`${n.title}（拖拽到文件夹可移动）`}
                  onDragStart={(event) => startKnowledgeDocumentDrag(event, 'notes', n.path, n.folder)}
                  className={`w-full p-2.5 rounded-xl text-left cursor-grab active:cursor-grabbing transition ${
                    selected
                      ? 'bg-primary-soft border border-primary/25'
                      : 'hover:bg-hover border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {n.pinned && <Pin className="w-3 h-3 text-primary shrink-0" />}
                    <span className={`text-xs font-semibold truncate ${selected ? 'text-primary' : 'text-txt'}`}>
                      {n.title}
                    </span>
                  </div>
                  <div className="text-[11px] text-txt-muted line-clamp-2 mt-1 leading-snug">
                    {n.excerpt || '空白笔记'}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-txt-muted mt-1.5">
                    <span>{n.folder || '未分类'}</span>
                    <span>{n.word_count} 字</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Center Editor */}
      {activeNote ? (
        <div className="flex-1 min-w-0 flex flex-col bg-card overflow-hidden">
          {/* Note header */}
          <div className="px-6 py-3 border-b border-border flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <input
                value={draftTitle}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftTitle(val);
                  scheduleSave(activeNote.path, val, draftTags, draftContent, activeNotePinnedRef.current);
                }}
                placeholder="输入笔记标题…"
                className="w-full bg-transparent text-lg font-bold text-txt focus:outline-none truncate"
              />
              <div className="flex items-center gap-3 mt-1 text-xs text-txt-muted">
                <input
                  value={draftTags}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftTags(val);
                    scheduleSave(activeNote.path, draftTitle, val, draftContent, activeNotePinnedRef.current);
                  }}
                  placeholder="添加标签，逗号分隔"
                  className="bg-transparent text-xs text-txt-secondary placeholder:text-txt-muted focus:outline-none min-w-[140px]"
                />
                <span
                  className={`shrink-0 ${
                    saveState === 'conflict' ? 'text-amber-500 font-medium' : ''
                  }`}
                >
                  {saveStatusLabel}
                </span>
                <span className="hidden xl:inline truncate opacity-60">{activeNote.path}</span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title={activeNote.pinned ? '取消置顶' : '置顶笔记'}
                onClick={() => {
                  const nextPinned = !activeNotePinnedRef.current;
                  activeNotePinnedRef.current = nextPinned;
                  setActiveNote((prev) => (prev ? { ...prev, pinned: nextPinned } : prev));
                  scheduleSave(activeNote.path, draftTitle, draftTags, draftContent, nextPinned);
                }}
                className={`p-1.5 rounded-lg transition ${
                  activeNote.pinned ? 'bg-primary-soft text-primary' : 'text-txt-muted hover:bg-hover hover:text-txt'
                }`}
              >
                <Pin className="w-4 h-4" />
              </button>
              <button type="button" title="移动到文件夹" aria-label="移动到文件夹"
                onClick={() => setMoveNoteOpen(true)}
                className="p-1.5 rounded-lg text-txt-muted hover:text-primary hover:bg-hover transition">
                <FolderInput className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="删除笔记"
                onClick={() => setDeleteConfirmNote(activeNote)}
                className="p-1.5 rounded-lg text-txt-muted hover:text-danger hover:bg-hover transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                title={showRightPanel ? '收起大纲与反链' : '展开大纲与反链'}
                onClick={() => setShowRightPanel((v) => !v)}
                className="p-1.5 rounded-lg text-txt-muted hover:text-txt hover:bg-hover transition"
              >
                {showRightPanel ? (
                  <PanelRightClose className="w-4 h-4" />
                ) : (
                  <PanelRightOpen className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <MarkdownEditor
            noteKey={`${activeNote.path}::${editorReloadSeq}`}
            markdown={draftContent}
            notes={notes}
            diagrams={diagrams}
            onChangeMarkdown={(nextMd) => {
              setDraftContent(nextMd);
              scheduleSave(activeNote.path, draftTitle, draftTags, nextMd, activeNotePinnedRef.current);
            }}
            onNavigateLink={handleNavigateLink}
            onUploadAsset={(filename, base64) => window.workbenchAPI.notes.saveAsset({ filename, base64 })}
            scrollToHeadingSignal={scrollSignal}
          />
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center bg-card">
          <EmptyState
            icon={<FileText className="w-6 h-6" />}
            title="选择或新建一篇知识笔记"
            action={
              <button type="button" onClick={() => { setNewNoteFolder(activeFolder === ALL_KNOWLEDGE_FOLDERS ? '' : activeFolder); setNewNoteModalOpen(true); }} className="wb-btn-primary">
                <FilePlus2 className="w-4 h-4" /> 新建笔记
              </button>
            }
          />
        </div>
      )}

      {/* Right Outline & Backlinks */}
      {activeNote && showRightPanel && (
        <OutlineBacklinksPanel
          headings={headings}
          outgoingLinks={outgoingLinks}
          backlinks={backlinks}
          onClickHeading={(text, index) => setScrollSignal({ text, index, seq: Date.now() })}
          onNavigateLink={handleNavigateLink}
          onOpenNotePath={openNote}
        />
      )}

      {/* New note + template modal */}
      <Modal
        open={newNoteModalOpen}
        title="新建知识笔记"
        maxWidthClass="max-w-2xl"
        onClose={() => setNewNoteModalOpen(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-txt-muted block mb-1">笔记标题</label>
              <input
                autoFocus
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isImeComposing(e)) handleCreateNote();
                }}
                placeholder="例如：数据结构 - 二叉树遍历"
                className="wb-input"
              />
            </div>
            <div>
              <label className="text-xs text-txt-muted block mb-1">存放文件夹</label>
              <WbSelect
                className="w-full"
                value={newNoteFolder}
                onChange={setNewNoteFolder}
                options={[{ value: '', label: '不归入文件夹' }, ...folders.map((f) => ({ value: f, label: f }))]}
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-txt-muted block mb-2">选择模板</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {NOTE_TEMPLATES.map((tpl) => {
                const active = selectedTemplate.id === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplate(tpl)}
                    className={`p-3 rounded-xl border text-left transition ${
                      active
                        ? 'border-primary bg-primary-soft'
                        : 'border-border bg-elevated/40 hover:border-border-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-txt">{tpl.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-card border border-border text-txt-secondary">
                        {tpl.badge}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewNoteModalOpen(false)} className="wb-btn-outline">
              取消
            </button>
            <button type="button" onClick={handleCreateNote} className="wb-btn-primary">
              创建并编辑
            </button>
          </div>
        </div>
      </Modal>

      {moveNoteOpen && activeNote && (
        <KnowledgeMoveDialog title={activeNote.title} folders={folders}
          currentFolder={activeNote.folder} onMove={handleMoveNote}
          onClose={() => setMoveNoteOpen(false)} />
      )}

      {/* Delete confirmation modal */}
      <Modal
        open={Boolean(deleteConfirmNote)}
        title="删除笔记"
        maxWidthClass="max-w-sm"
        onClose={() => setDeleteConfirmNote(null)}
      >
        {deleteConfirmNote && (
          <div className="space-y-4">
            <div className="text-sm text-txt">确认删除「{deleteConfirmNote.title}」？</div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmNote(null)}
                className="wb-btn-outline text-xs py-1.5"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteNote}
                className="wb-btn-danger text-xs py-1.5"
              >
                确认删除
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* External modification conflict resolution modal */}
      <Modal
        open={Boolean(conflictState)}
        title="检测到笔记外部变更"
        maxWidthClass="max-w-4xl"
        onClose={() => {
          if (!resolvingConflict) setConflictState(null);
        }}
      >
        {conflictState && conflictDiff && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-txt-secondary">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="font-mono truncate">{conflictState.path}</span>
            </div>

            {conflictMetaDiffs.length > 0 && (
              <div className="rounded-xl border border-border bg-elevated/40 px-3.5 py-2.5 space-y-1.5 text-xs">
                {conflictMetaDiffs.map((m) => (
                  <div key={m.field} className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-txt-muted w-10 shrink-0">{m.field}</span>
                    <span className="px-2 py-0.5 rounded bg-primary-soft text-txt">本地：{m.local}</span>
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-txt">磁盘：{m.disk}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-border bg-elevated/40 overflow-hidden flex flex-col">
                <div className="px-3.5 py-2 border-b border-border flex items-center justify-between text-xs">
                  <span className="font-semibold text-txt">当前编辑版本</span>
                  <span className="text-txt-muted truncate max-w-[180px]">
                    {conflictState.localTitle}
                  </span>
                </div>
                <div className="p-3 max-h-[300px] overflow-auto font-mono text-xs space-y-0.5 leading-relaxed">
                  {conflictDiff.localMarked.map((row) => (
                    <div
                      key={row.key}
                      className={`px-2 py-0.5 rounded whitespace-pre-wrap break-all ${
                        row.empty
                          ? 'opacity-30 select-none'
                          : row.changed
                            ? 'bg-primary-soft text-txt'
                            : 'text-txt-secondary'
                      }`}
                    >
                      <span className="inline-block w-7 text-[10px] text-txt-muted select-none">
                        {row.lineNo ?? ''}
                      </span>
                      {row.text || ' '}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-elevated/40 overflow-hidden flex flex-col">
                <div className="px-3.5 py-2 border-b border-border flex items-center justify-between text-xs">
                  <span className="font-semibold text-txt">磁盘最新版本</span>
                  <span className="text-txt-muted truncate max-w-[180px]">
                    {conflictState.diskNote.title}
                  </span>
                </div>
                <div className="p-3 max-h-[300px] overflow-auto font-mono text-xs space-y-0.5 leading-relaxed">
                  {conflictDiff.diskMarked.map((row) => (
                    <div
                      key={row.key}
                      className={`px-2 py-0.5 rounded whitespace-pre-wrap break-all ${
                        row.empty
                          ? 'opacity-30 select-none'
                          : row.changed
                            ? 'bg-amber-500/15 text-txt'
                            : 'text-txt-secondary'
                      }`}
                    >
                      <span className="inline-block w-7 text-[10px] text-txt-muted select-none">
                        {row.lineNo ?? ''}
                      </span>
                      {row.text || ' '}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resolvingConflict}
                onClick={() => handleResolveConflict('use-disk')}
                className="wb-btn-outline text-xs py-1.5"
              >
                采用磁盘版本
              </button>
              <button
                type="button"
                disabled={resolvingConflict}
                onClick={() => handleResolveConflict('save-copy')}
                className="wb-btn-outline text-xs py-1.5 border-primary/40 text-primary bg-primary-soft/60"
              >
                <CopyPlus className="w-3.5 h-3.5" /> 另存为冲突副本
              </button>
              <button
                type="button"
                disabled={resolvingConflict}
                onClick={() => handleResolveConflict('keep-local')}
                className="wb-btn-primary text-xs py-1.5"
              >
                覆盖为我的版本
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

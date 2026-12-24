import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { Modal } from '../../components/common/Modal';
import { NOTE_TEMPLATES, type NoteTemplate } from '../../core/templates';
import { useAppStore } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import type { BacklinkItem, DiagramMeta, NoteDetail, NoteMeta } from '../../types/workbench';
import { extractHeadings, extractOutgoingLinks, type ParsedWikiLink } from './markdownCodec';
import { MarkdownEditor } from './MarkdownEditor';
import { OutlineBacklinksPanel } from './OutlineBacklinksPanel';

export const NotesView: React.FC = () => {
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
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [backlinks, setBacklinks] = useState<BacklinkItem[]>([]);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [scrollSignal, setScrollSignal] = useState<{ text: string; seq: number } | null>(null);

  const [newNoteModalOpen, setNewNoteModalOpen] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteFolder, setNewNoteFolder] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<NoteTemplate>(NOTE_TEMPLATES[1]);
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const saveTimerRef = useRef<number | null>(null);
  const activeNotePathRef = useRef<string | null>(null);
  const deletedPathsRef = useRef<Set<string>>(new Set());
  const creatingRef = useRef(false);

  useEffect(() => {
    activeNotePathRef.current = activeNote?.path ?? null;
  }, [activeNote]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, []);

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

  const openNote = useCallback(async (relPath: string) => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      const detail = await window.workbenchAPI.notes.get(relPath);
      deletedPathsRef.current.delete(detail.path);
      activeNotePathRef.current = detail.path;
      setActiveNote(detail);
      setDraftTitle(detail.title);
      setDraftTags(detail.tags.join(', '));
      setDraftContent(detail.content);
      setSaveState('saved');
      const bl = await window.workbenchAPI.notes.getBacklinks(detail.path, detail.title);
      if (activeNotePathRef.current === detail.path) {
        setBacklinks(bl);
      }
    } catch (err) {
      pushToast(`无法打开笔记: ${String(err)}`, 'error');
    }
  }, [pushToast]);

  useEffect(() => {
    loadList().then((list) => {
      const nav = consumePendingNavigation();
      if (nav?.module === 'notes') {
        if (nav.notePath) {
          openNote(nav.notePath);
          return;
        }
        if (nav.action === 'new-note') {
          setNewNoteModalOpen(true);
        }
      }
      if (!activeNote && list.length > 0) {
        openNote(list[0].path);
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
      if (activeFolder !== '__ALL__') {
        if (activeFolder === '' ? n.folder !== '' : n.folder !== activeFolder && !n.folder.startsWith(`${activeFolder}/`)) {
          return false;
        }
      }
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
      setSaveState('saving');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        saveTimerRef.current = null;
        if (deletedPathsRef.current.has(relPath) || activeNotePathRef.current !== relPath) {
          return;
        }
        try {
          const tags = tagsStr
            .split(/[,，]/)
            .map((t) => t.trim())
            .filter(Boolean);
          const saved = await window.workbenchAPI.notes.save({
            path: relPath,
            title: title.trim() || '未命名笔记',
            tags,
            pinned,
            content,
          });
          if (activeNotePathRef.current === relPath && !deletedPathsRef.current.has(relPath)) {
            setActiveNote(saved);
            setSaveState('saved');
          }
          loadList();
        } catch (err) {
          pushToast(`保存失败: ${String(err)}`, 'error');
        }
      }, 450);
    },
    [loadList, pushToast]
  );

  const headings = useMemo(() => extractHeadings(draftContent), [draftContent]);
  const outgoingLinks = useMemo(() => extractOutgoingLinks(draftContent), [draftContent]);

  const handleNavigateLink = async (link: ParsedWikiLink) => {
    if (link.kind === 'mindmap') {
      navigateTo({ module: 'mindmap', diagramId: link.id });
      return;
    }
    if (link.kind === 'flowchart') {
      navigateTo({ module: 'flowchart', diagramId: link.id });
      return;
    }
    const targetLower = link.target.toLowerCase();
    const matched = notes.find(
      (n) =>
        n.title.toLowerCase() === targetLower ||
        n.path.toLowerCase() === targetLower ||
        n.path.replace(/\.md$/i, '').toLowerCase() === targetLower
    );
    if (matched) {
      openNote(matched.path);
    } else {
      const created = await window.workbenchAPI.notes.create({
        title: link.target,
        content: `# ${link.target}\n\n`,
        tags: [],
      });
      await loadList();
      await openNote(created.path);
      pushToast(`已创建并跳转到新笔记「${link.target}」`, 'success');
    }
  };

  const handleCreateNote = async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    try {
      const title = newNoteTitle.trim() || selectedTemplate.name;
      const folder = newNoteFolder.trim() || selectedTemplate.defaultFolder;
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

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    try {
      await window.workbenchAPI.notes.createFolder(newFolderName.trim());
      setNewFolderName('');
      setNewFolderModalOpen(false);
      loadList();
      pushToast('已新建文件夹', 'success');
    } catch (err) {
      pushToast(`创建文件夹失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const handleDeleteNote = async () => {
    if (!activeNote) return;
    const targetPath = activeNote.path;
    const targetTitle = activeNote.title;
    deletedPathsRef.current.add(targetPath);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    activeNotePathRef.current = null;
    setActiveNote(null);
    try {
      await window.workbenchAPI.notes.remove(targetPath);
      pushToast(`已删除「${targetTitle}」`, 'info');
      const next = await loadList();
      if (next.length > 0) openNote(next[0].path);
      bumpNotes();
    } catch (err) {
      pushToast(`删除失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  return (
    <div className="h-full flex overflow-hidden">
      {/* Left Sidebar: Folders, Tags & Note List */}
      <aside className="w-[260px] shrink-0 border-r border-border bg-sidebar flex flex-col overflow-hidden">
        <div className="p-3 border-b border-border space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setNewNoteFolder(activeFolder !== '__ALL__' ? activeFolder : '');
                setNewNoteModalOpen(true);
              }}
              className="wb-btn-primary flex-1 text-xs py-1.5"
            >
              <FilePlus2 className="w-3.5 h-3.5" /> 新建笔记
            </button>
            <button
              type="button"
              title="新建文件夹"
              onClick={() => setNewFolderModalOpen(true)}
              className="wb-btn-outline p-1.5"
            >
              <FolderPlus className="w-4 h-4" />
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
          <button
            type="button"
            onClick={() => {
              setActiveFolder('__ALL__');
              setActiveTag(null);
            }}
            className={`w-full flex items-center justify-between px-2 py-1 rounded-lg text-xs transition ${
              activeFolder === '__ALL__' && !activeTag
                ? 'bg-primary-soft text-primary font-medium'
                : 'text-txt-secondary hover:bg-hover'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> 全部笔记
            </span>
            <span className="text-[10px] opacity-70">{notes.length}</span>
          </button>

          {folders.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setActiveFolder(f);
                setActiveTag(null);
              }}
              className={`w-full flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs truncate transition ${
                activeFolder === f
                  ? 'bg-primary-soft text-primary font-medium'
                  : 'text-txt-secondary hover:bg-hover'
              }`}
            >
              <Folder className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{f}</span>
            </button>
          ))}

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
                  className={`w-full p-2.5 rounded-xl text-left transition ${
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
                    {n.excerpt || '（空白笔记）'}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-txt-muted mt-1.5">
                    <span>{n.folder || '根目录'}</span>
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
                  scheduleSave(activeNote.path, val, draftTags, draftContent, activeNote.pinned);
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
                    scheduleSave(activeNote.path, draftTitle, val, draftContent, activeNote.pinned);
                  }}
                  placeholder="标签（逗号分隔）"
                  className="bg-transparent text-xs text-txt-secondary placeholder:text-txt-muted focus:outline-none min-w-[140px]"
                />
                <span className="shrink-0">{saveState === 'saving' ? '正在保存…' : '已本地保存'}</span>
                <span className="hidden xl:inline truncate opacity-60">{activeNote.path}</span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title={activeNote.pinned ? '取消置顶' : '置顶笔记'}
                onClick={() =>
                  scheduleSave(activeNote.path, draftTitle, draftTags, draftContent, !activeNote.pinned)
                }
                className={`p-1.5 rounded-lg transition ${
                  activeNote.pinned ? 'bg-primary-soft text-primary' : 'text-txt-muted hover:bg-hover hover:text-txt'
                }`}
              >
                <Pin className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="删除笔记"
                onClick={handleDeleteNote}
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
            noteKey={activeNote.path}
            markdown={draftContent}
            notes={notes}
            diagrams={diagrams}
            onChangeMarkdown={(nextMd) => {
              setDraftContent(nextMd);
              scheduleSave(activeNote.path, draftTitle, draftTags, nextMd, activeNote.pinned);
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
            description="支持所见即所得 Markdown、数学公式、代码高亮、学习模板与双向链接。"
            action={
              <button type="button" onClick={() => setNewNoteModalOpen(true)} className="wb-btn-primary">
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
          onClickHeading={(text) => setScrollSignal({ text, seq: Date.now() })}
          onNavigateLink={handleNavigateLink}
          onOpenNotePath={openNote}
        />
      )}

      {/* New note + template modal */}
      <Modal
        open={newNoteModalOpen}
        title="新建知识笔记"
        subtitle="选择一个学习模板快速开始，或创建空白笔记"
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
                  if (e.key === 'Enter') handleCreateNote();
                }}
                placeholder="例如：数据结构 - 二叉树遍历"
                className="wb-input"
              />
            </div>
            <div>
              <label className="text-xs text-txt-muted block mb-1">存放文件夹（可选）</label>
              <input
                value={newNoteFolder}
                onChange={(e) => setNewNoteFolder(e.target.value)}
                placeholder={selectedTemplate.defaultFolder || '默认根目录'}
                className="wb-input"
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
                    <p className="text-xs text-txt-muted mt-1">{tpl.description}</p>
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

      {/* New folder modal */}
      <Modal
        open={newFolderModalOpen}
        title="新建笔记文件夹"
        maxWidthClass="max-w-sm"
        onClose={() => setNewFolderModalOpen(false)}
      >
        <div className="space-y-4">
          <input
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFolder();
            }}
            placeholder="例如：计算机基础/操作系统"
            className="wb-input"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewFolderModalOpen(false)} className="wb-btn-outline">
              取消
            </button>
            <button type="button" onClick={handleCreateFolder} className="wb-btn-primary">
              创建文件夹
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

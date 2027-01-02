import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, mergeAttributes, Node as TipTapNode, useEditor, type Editor } from '@tiptap/react';
import { EditorState } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { common, createLowlight } from 'lowlight';
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  Eye,
  FileCode2,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Network,
  Quote,
  Strikethrough,
  Table as TableIcon,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { isImeComposing } from '../../core/ime';
import type { DiagramMeta, NoteMeta } from '../../types/workbench';
import { htmlToMarkdown, markdownToHtml, parseWikiLinkTarget, type ParsedWikiLink } from './markdownCodec';

const lowlight = createLowlight(common);

function renderKatexToEl(el: HTMLElement, latex: string, displayMode: boolean): void {
  const trimmed = latex.trim();
  el.setAttribute('data-latex', trimmed);
  try {
    el.innerHTML = katex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    el.textContent = trimmed;
  }
}

const MathInline = TipTapNode.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') || '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex || '' }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-latex]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ class: 'katex-inline-wrapper' }, HTMLAttributes),
      String(node.attrs.latex || ''),
    ];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span');
      dom.className = 'katex-inline-wrapper';
      dom.contentEditable = 'false';
      renderKatexToEl(dom, String(node.attrs.latex || ''), false);
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type.name !== 'mathInline') return false;
          renderKatexToEl(dom, String(updatedNode.attrs.latex || ''), false);
          return true;
        },
      };
    };
  },
});

const MathBlock = TipTapNode.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') || '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex || '' }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-latex]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ class: 'katex-block-wrapper' }, HTMLAttributes),
      String(node.attrs.latex || ''),
    ];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div');
      dom.className = 'katex-block-wrapper';
      dom.contentEditable = 'false';
      renderKatexToEl(dom, String(node.attrs.latex || ''), true);
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type.name !== 'mathBlock') return false;
          renderKatexToEl(dom, String(updatedNode.attrs.latex || ''), true);
          return true;
        },
      };
    };
  },
});

// Extend Link to preserve data-wikilink attribute for [[双链]]
const WikiAwareLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      'data-wikilink': {
        default: null,
        parseHTML: (el) => el.getAttribute('data-wikilink'),
        renderHTML: (attrs) => (attrs['data-wikilink'] ? { 'data-wikilink': attrs['data-wikilink'] } : {}),
      },
      class: {
        default: null,
        parseHTML: (el) => el.getAttribute('class'),
        renderHTML: (attrs) => (attrs.class ? { class: attrs.class } : {}),
      },
    };
  },
});

interface MarkdownEditorProps {
  noteKey: string;
  markdown: string;
  notes: NoteMeta[];
  diagrams: DiagramMeta[];
  onChangeMarkdown: (nextMd: string) => void;
  onNavigateLink: (link: ParsedWikiLink) => void;
  onUploadAsset: (filename: string, base64: string) => Promise<{ relativePath: string; assetUrl: string }>;
  scrollToHeadingSignal?: { text: string; index: number; seq: number } | null;
}

interface SuggestionItem {
  id: string;
  label: string;
  sublabel: string;
  kind: 'note' | 'mindmap' | 'flowchart' | 'block';
  run: () => void;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  noteKey,
  markdown,
  notes,
  diagrams,
  onChangeMarkdown,
  onNavigateLink,
  onUploadAsset,
  scrollToHeadingSignal,
}) => {
  const [sourceMode, setSourceMode] = useState(false);
  const [sourceText, setSourceText] = useState(markdown);
  const [suggestMode, setSuggestMode] = useState<'none' | 'slash' | 'wikilink'>('none');
  const [suggestQuery, setSuggestQuery] = useState('');
  const [suggestPos, setSuggestPos] = useState<{ top: number; left: number }>({ top: 120, left: 60 });
  const [suggestIdx, setSuggestIdx] = useState(0);

  const lastLoadedKeyRef = useRef<string>('');
  const editorWrapRef = useRef<HTMLDivElement>(null);
  const sourceTextareaRef = useRef<HTMLTextAreaElement>(null);
  const ignoreUpdateRef = useRef(false);
  const editorRef = useRef<Editor | null>(null);
  const suggestModeRef = useRef<'none' | 'slash' | 'wikilink'>('none');

  const onChangeMarkdownRef = useRef(onChangeMarkdown);
  const onNavigateLinkRef = useRef(onNavigateLink);
  const onUploadAssetRef = useRef(onUploadAsset);
  onChangeMarkdownRef.current = onChangeMarkdown;
  onNavigateLinkRef.current = onNavigateLink;
  onUploadAssetRef.current = onUploadAsset;
  suggestModeRef.current = suggestMode;

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        codeBlock: false,
      }),
      CodeBlockLowlight.configure({
        lowlight,
      }),
      Placeholder.configure({
        placeholder: '开始写作…',
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Image,
      Highlight,
      MathInline,
      MathBlock,
      WikiAwareLink.configure({
        openOnClick: false,
        autolink: true,
      }),
    ],
    []
  );

  const editor = useEditor({
    extensions,
    editorProps: {
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const anchor = target?.closest('a[data-wikilink]') as HTMLAnchorElement | null;
        if (anchor) {
          event.preventDefault();
          const raw = anchor.getAttribute('data-wikilink') || '';
          if (raw) onNavigateLinkRef.current(parseWikiLinkTarget(raw));
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (!file) continue;
            event.preventDefault();
            const capturedKey = lastLoadedKeyRef.current;
            const reader = new FileReader();
            reader.onerror = () => {
              useAppStore.getState().pushToast('读取剪贴板图片失败', 'error');
            };
            reader.onload = async () => {
              try {
                const base64 = String(reader.result || '');
                const saved = await onUploadAssetRef.current(file.name || 'paste.png', base64);
                if (lastLoadedKeyRef.current !== capturedKey) return;
                editorRef.current?.chain().focus().setImage({ src: saved.assetUrl, alt: file.name || '图片' }).run();
              } catch (err) {
                useAppStore
                  .getState()
                  .pushToast(`粘贴图片失败：${err instanceof Error ? err.message : String(err)}`, 'error');
              }
            };
            reader.readAsDataURL(file);
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (ignoreUpdateRef.current) return;
      const md = htmlToMarkdown(ed.getHTML());
      setSourceText(md);
      onChangeMarkdownRef.current(md);

      // Detect "/" slash or "[[" wikilink trigger right before caret
      const { from } = ed.state.selection;
      const textBefore = ed.state.doc.textBetween(Math.max(0, from - 32), from, '\n', ' ');
      const coords = ed.view.coordsAtPos(from);
      const wrapEl = editorWrapRef.current;
      const wrapRect = wrapEl?.getBoundingClientRect();
      const scrollTop = wrapEl?.scrollTop ?? 0;
      const popupMaxHeight = 280;

      let top = 120;
      if (wrapRect && wrapEl) {
        const relBottom = coords.bottom - wrapRect.top;
        const relTop = coords.top - wrapRect.top;
        const spaceBelow = wrapRect.height - relBottom;
        if (spaceBelow < popupMaxHeight && relTop > popupMaxHeight) {
          top = Math.max(8, relTop + scrollTop - popupMaxHeight - 6);
        } else {
          top = relBottom + scrollTop + 6;
        }
      }
      const left = wrapRect ? Math.min(coords.left - wrapRect.left, Math.max(20, wrapRect.width - 280)) : 40;

      const wikiMatch = textBefore.match(/\[\[([^\[\]\n]*)$/);
      if (wikiMatch) {
        setSuggestMode('wikilink');
        setSuggestQuery(wikiMatch[1]);
        setSuggestPos({ top, left });
        setSuggestIdx(0);
        return;
      }

      const slashMatch = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9\u4e00-\u9fff]*)$/);
      if (slashMatch) {
        setSuggestMode('slash');
        setSuggestQuery(slashMatch[1]);
        setSuggestPos({ top, left });
        setSuggestIdx(0);
        return;
      }

      if (suggestModeRef.current !== 'none') setSuggestMode('none');
    },
  });

  editorRef.current = editor;

  // Load new note when noteKey changes and reset ProseMirror history so Ctrl+Z never leaks prior note
  useEffect(() => {
    if (!editor) return;
    if (lastLoadedKeyRef.current === noteKey) return;
    lastLoadedKeyRef.current = noteKey;
    ignoreUpdateRef.current = true;
    try {
      setSourceText(markdown);
      editor.commands.setContent(markdownToHtml(markdown), false);
      if (editor.view && !editor.isDestroyed) {
        const freshState = EditorState.create({
          doc: editor.state.doc,
          plugins: editor.state.plugins,
          schema: editor.state.schema,
        });
        editor.view.updateState(freshState);
      }
      setSuggestMode('none');
    } finally {
      ignoreUpdateRef.current = false;
    }
  }, [editor, noteKey, markdown]);

  // Scroll to heading on outline click (supports duplicate headings & source mode)
  useEffect(() => {
    if (!scrollToHeadingSignal) return;
    if (sourceMode) {
      const ta = sourceTextareaRef.current;
      if (!ta) return;
      const lines = sourceText.split(/\r?\n/);
      let inCode = false;
      let headingIdx = 0;
      let targetLine = -1;
      let fallbackLine = -1;

      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim().startsWith('```')) {
          inCode = !inCode;
          continue;
        }
        if (inCode) continue;
        const m = lines[i].match(/^(#{1,4})\s+(.+)$/);
        if (m) {
          const clean = m[2].replace(/[*_`~]/g, '').trim();
          if (headingIdx === scrollToHeadingSignal.index) {
            targetLine = i;
            break;
          }
          if (fallbackLine === -1 && clean === scrollToHeadingSignal.text.trim()) {
            fallbackLine = i;
          }
          headingIdx++;
        }
      }

      const lineNo = targetLine >= 0 ? targetLine : fallbackLine;
      if (lineNo >= 0) {
        let offset = 0;
        for (let i = 0; i < lineNo; i++) {
          offset += lines[i].length + 1;
        }
        ta.focus();
        ta.setSelectionRange(offset, offset + lines[lineNo].length);
        const lineHeight = parseFloat(window.getComputedStyle(ta).lineHeight) || 22;
        ta.scrollTop = Math.max(0, lineNo * lineHeight - ta.clientHeight / 3);
      }
      return;
    }

    if (!editorWrapRef.current) return;
    const headings = Array.from(
      editorWrapRef.current.querySelectorAll('.tiptap h1, .tiptap h2, .tiptap h3, .tiptap h4')
    );
    const indexedTarget = headings[scrollToHeadingSignal.index];
    if (indexedTarget) {
      indexedTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    for (const h of headings) {
      if ((h.textContent || '').trim() === scrollToHeadingSignal.text.trim()) {
        h.scrollIntoView({ behavior: 'smooth', block: 'center' });
        break;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollToHeadingSignal]);

  const deleteTriggerText = (prefix: string) => {
    if (!editor) return;
    const { from } = editor.state.selection;
    const textBefore = editor.state.doc.textBetween(Math.max(0, from - 40), from, '\n', ' ');
    const idx = textBefore.lastIndexOf(prefix);
    if (idx >= 0) {
      const len = textBefore.length - idx;
      editor.chain().focus().deleteRange({ from: from - len, to: from }).run();
    }
  };

  const insertWikiLinkNode = (raw: string, label: string, kind: 'note' | 'mindmap' | 'flowchart') => {
    if (!editor) return;
    const icon = kind === 'mindmap' ? '🧠 ' : kind === 'flowchart' ? '🔀 ' : '📄 ';
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'text',
          text: `${icon}${label}`,
          marks: [
            {
              type: 'link',
              attrs: {
                href: '#wikilink',
                class: 'wikilink-pill',
                'data-wikilink': raw,
              },
            },
          ],
        },
        { type: 'text', text: ' ' },
      ])
      .run();
  };

  const insertWikiLink = (raw: string, label: string, kind: 'note' | 'mindmap' | 'flowchart') => {
    if (!editor) return;
    deleteTriggerText('[[');
    insertWikiLinkNode(raw, label, kind);
    setSuggestMode('none');
  };

  const suggestions = useMemo<SuggestionItem[]>(() => {
    const q = suggestQuery.trim().toLowerCase();
    if (suggestMode === 'wikilink') {
      const list: SuggestionItem[] = [
        ...notes.map((n) => ({
          id: `n:${n.path}`,
          label: n.title,
          sublabel: n.folder ? `笔记 · ${n.folder}` : '知识笔记',
          kind: 'note' as const,
          run: () => insertWikiLink(n.title, n.title, 'note'),
        })),
        ...diagrams.map((d) => ({
          id: `d:${d.kind}:${d.id}`,
          label: d.title,
          sublabel: d.kind === 'mindmap' ? '思维导图' : '流程图',
          kind: d.kind,
          run: () => insertWikiLink(`${d.kind}:${d.id}|${d.title}`, d.title, d.kind),
        })),
      ];
      return (q ? list.filter((i) => i.label.toLowerCase().includes(q) || i.sublabel.toLowerCase().includes(q)) : list).slice(0, 10);
    }

    if (suggestMode === 'slash') {
      const blocks: SuggestionItem[] = [
        {
          id: 'h1',
          label: '一级标题',
          sublabel: '大章节标题',
          kind: 'block',
          run: () => {
            deleteTriggerText('/');
            editor?.chain().focus().toggleHeading({ level: 1 }).run();
            setSuggestMode('none');
          },
        },
        {
          id: 'h2',
          label: '二级标题',
          sublabel: '小节标题',
          kind: 'block',
          run: () => {
            deleteTriggerText('/');
            editor?.chain().focus().toggleHeading({ level: 2 }).run();
            setSuggestMode('none');
          },
        },
        {
          id: 'todo',
          label: '待办勾选列表',
          sublabel: '勾选清单',
          kind: 'block',
          run: () => {
            deleteTriggerText('/');
            editor?.chain().focus().toggleTaskList().run();
            setSuggestMode('none');
          },
        },
        {
          id: 'code',
          label: '代码块',
          sublabel: '代码片段',
          kind: 'block',
          run: () => {
            deleteTriggerText('/');
            editor?.chain().focus().toggleCodeBlock().run();
            setSuggestMode('none');
          },
        },
        {
          id: 'quote',
          label: '引用高亮块',
          sublabel: '重点结论',
          kind: 'block',
          run: () => {
            deleteTriggerText('/');
            editor?.chain().focus().toggleBlockquote().run();
            setSuggestMode('none');
          },
        },
        {
          id: 'table',
          label: '3×3 表格',
          sublabel: '结构化表格',
          kind: 'block',
          run: () => {
            deleteTriggerText('/');
            editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
            setSuggestMode('none');
          },
        },
        {
          id: 'hr',
          label: '分割线',
          sublabel: '分隔段落',
          kind: 'block',
          run: () => {
            deleteTriggerText('/');
            editor?.chain().focus().setHorizontalRule().run();
            setSuggestMode('none');
          },
        },
        ...diagrams.slice(0, 4).map((d) => ({
          id: `embed-${d.kind}-${d.id}`,
          label: `引用${d.kind === 'mindmap' ? '导图' : '流程图'}：${d.title}`,
          sublabel: d.kind === 'mindmap' ? '思维导图' : '流程图',
          kind: d.kind,
          run: () => {
            deleteTriggerText('/');
            insertWikiLinkNode(`${d.kind}:${d.id}|${d.title}`, d.title, d.kind);
            setSuggestMode('none');
          },
        })),
      ];
      return q ? blocks.filter((b) => b.label.toLowerCase().includes(q) || b.sublabel.toLowerCase().includes(q)) : blocks;
    }

    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestMode, suggestQuery, notes, diagrams, editor]);

  const activeSuggestIdx = suggestions.length > 0 ? Math.min(suggestIdx, suggestions.length - 1) : 0;

  const toggleSourceMode = () => {
    if (!sourceMode) {
      if (editor) {
        const md = htmlToMarkdown(editor.getHTML());
        setSourceText(md);
      }
      setSuggestMode('none');
      setSourceMode(true);
    } else {
      if (editor) {
        ignoreUpdateRef.current = true;
        try {
          editor.commands.setContent(markdownToHtml(sourceText), false);
          onChangeMarkdown(sourceText);
        } finally {
          ignoreUpdateRef.current = false;
        }
      }
      setSourceMode(false);
    }
  };

  const toolBtn = (onClick: () => void, active: boolean, title: string, icon: React.ReactNode) => (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`p-1.5 rounded-lg transition ${
        active ? 'bg-primary-soft text-primary' : 'text-txt-secondary hover:bg-hover hover:text-txt'
      }`}
    >
      {icon}
    </button>
  );

  const inTable = !sourceMode && Boolean(editor?.isActive('table'));

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Compact formatting toolbar */}
      <div className="px-4 py-1.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2">
        <div className={`flex flex-wrap items-center gap-0.5 ${sourceMode ? 'opacity-40 pointer-events-none' : ''}`}>
          {toolBtn(() => editor?.chain().focus().toggleHeading({ level: 1 }).run(), Boolean(editor?.isActive('heading', { level: 1 })), '标题 1', <Heading1 className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleHeading({ level: 2 }).run(), Boolean(editor?.isActive('heading', { level: 2 })), '标题 2', <Heading2 className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleHeading({ level: 3 }).run(), Boolean(editor?.isActive('heading', { level: 3 })), '标题 3', <Heading3 className="w-4 h-4" />)}
          <span className="w-px h-4 bg-border mx-1" />
          {toolBtn(() => editor?.chain().focus().toggleBold().run(), Boolean(editor?.isActive('bold')), '加粗', <Bold className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleItalic().run(), Boolean(editor?.isActive('italic')), '斜体', <Italic className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleStrike().run(), Boolean(editor?.isActive('strike')), '删除线', <Strikethrough className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleHighlight().run(), Boolean(editor?.isActive('highlight')), '荧光高亮', <Highlighter className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleCode().run(), Boolean(editor?.isActive('code')), '行内代码', <Code className="w-4 h-4" />)}
          <span className="w-px h-4 bg-border mx-1" />
          {toolBtn(() => editor?.chain().focus().toggleBulletList().run(), Boolean(editor?.isActive('bulletList')), '无序列表', <List className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleOrderedList().run(), Boolean(editor?.isActive('orderedList')), '有序列表', <ListOrdered className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleTaskList().run(), Boolean(editor?.isActive('taskList')), '勾选待办', <CheckSquare className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleBlockquote().run(), Boolean(editor?.isActive('blockquote')), '引用', <Quote className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().toggleCodeBlock().run(), Boolean(editor?.isActive('codeBlock')), '代码块', <Code2 className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), Boolean(editor?.isActive('table')), '插入表格', <TableIcon className="w-4 h-4" />)}
          {toolBtn(() => editor?.chain().focus().setHorizontalRule().run(), false, '分割线', <Minus className="w-4 h-4" />)}
          {toolBtn(() => {
            editor?.chain().focus().insertContent('[[').run();
          }, false, '插入双链', <Link2 className="w-4 h-4" />)}

          {inTable && (
            <>
              <span className="w-px h-4 bg-border mx-1" />
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => editor?.chain().focus().addRowAfter().run()}
                  className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-txt-secondary hover:bg-hover hover:text-txt transition"
                >
                  加行
                </button>
                <button
                  type="button"
                  onClick={() => editor?.chain().focus().addColumnAfter().run()}
                  className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-txt-secondary hover:bg-hover hover:text-txt transition"
                >
                  加列
                </button>
                <button
                  type="button"
                  onClick={() => editor?.chain().focus().deleteRow().run()}
                  className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-txt-secondary hover:bg-hover hover:text-txt transition"
                >
                  删行
                </button>
                <button
                  type="button"
                  onClick={() => editor?.chain().focus().deleteColumn().run()}
                  className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-txt-secondary hover:bg-hover hover:text-txt transition"
                >
                  删列
                </button>
                <button
                  type="button"
                  onClick={() => editor?.chain().focus().deleteTable().run()}
                  className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-danger hover:bg-hover transition"
                >
                  删表
                </button>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={toggleSourceMode}
          className="wb-btn-outline py-1 px-2.5 text-xs shrink-0"
        >
          {sourceMode ? (
            <>
              <Eye className="w-3.5 h-3.5 text-primary" /> 所见即所得
            </>
          ) : (
            <>
              <FileCode2 className="w-3.5 h-3.5" /> Markdown 源码
            </>
          )}
        </button>
      </div>

      {/* Body */}
      <div
        ref={editorWrapRef}
        className="relative flex-1 overflow-y-auto px-8 py-6 bg-card"
        onKeyDownCapture={(e) => {
          if (sourceMode || suggestMode === 'none' || suggestions.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            setSuggestIdx((i) => Math.min(suggestions.length - 1, i + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            setSuggestIdx((i) => Math.max(0, i - 1));
          } else if (e.key === 'Enter' && !isImeComposing(e)) {
            e.preventDefault();
            e.stopPropagation();
            suggestions[activeSuggestIdx]?.run();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setSuggestMode('none');
          }
        }}
      >
        {sourceMode ? (
          <textarea
            key={noteKey}
            ref={sourceTextareaRef}
            value={sourceText}
            onChange={(e) => {
              setSourceText(e.target.value);
              onChangeMarkdown(e.target.value);
            }}
            spellCheck={false}
            className="w-full h-full min-h-[500px] bg-transparent text-sm font-mono leading-relaxed text-txt focus:outline-none resize-none"
            placeholder="Markdown 源码…"
          />
        ) : (
          <div className="max-w-3xl mx-auto">
            <EditorContent editor={editor} />
          </div>
        )}

        {/* Slash / Wikilink Popup */}
        {!sourceMode && suggestMode !== 'none' && suggestions.length > 0 && (
          <div
            className="absolute z-40 w-[270px] bg-card border border-border rounded-xl shadow-float p-1.5 max-h-[280px] overflow-y-auto"
            style={{ top: suggestPos.top, left: Math.max(16, suggestPos.left) }}
          >
            <div className="px-2 py-1 text-[10px] font-semibold text-txt-muted uppercase">
              {suggestMode === 'wikilink' ? '插入双链引用' : '快捷内容块'}
            </div>
            {suggestions.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  item.run();
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition ${
                  idx === activeSuggestIdx ? 'bg-primary-soft text-primary' : 'hover:bg-hover text-txt'
                }`}
              >
                {item.kind === 'mindmap' ? (
                  <Network className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                ) : item.kind === 'flowchart' ? (
                  <GitBranch className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : item.kind === 'note' ? (
                  <Link2 className="w-3.5 h-3.5 text-primary shrink-0" />
                ) : null}
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{item.label}</div>
                  <div className="text-[10px] text-txt-muted truncate">{item.sublabel}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

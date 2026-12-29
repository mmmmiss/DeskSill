import React from 'react';
import { ArrowUpRight, FileText, GitBranch, Link2, List, Network } from 'lucide-react';
import type { BacklinkItem } from '../../types/workbench';
import type { HeadingItem, ParsedWikiLink } from './markdownCodec';

interface OutlineBacklinksPanelProps {
  headings: HeadingItem[];
  outgoingLinks: ParsedWikiLink[];
  backlinks: BacklinkItem[];
  onClickHeading: (text: string, index: number) => void;
  onNavigateLink: (link: ParsedWikiLink) => void;
  onOpenNotePath: (relPath: string) => void;
}

export const OutlineBacklinksPanel: React.FC<OutlineBacklinksPanelProps> = ({
  headings,
  outgoingLinks,
  backlinks,
  onClickHeading,
  onNavigateLink,
  onOpenNotePath,
}) => {
  return (
    <aside className="w-[238px] shrink-0 border-l border-border bg-card flex flex-col overflow-y-auto p-3.5 space-y-5">
      {/* Outline */}
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-txt-muted uppercase tracking-wider mb-2">
          <List className="w-3.5 h-3.5" /> 文章大纲
        </div>
        {headings.length === 0 ? (
          <div className="text-xs text-txt-muted pl-1">暂无标题</div>
        ) : (
          <div className="space-y-0.5">
            {headings.map((h) => (
              <button
                key={`${h.index}-${h.text}`}
                type="button"
                onClick={() => onClickHeading(h.text, h.index)}
                style={{ paddingLeft: `${8 + (h.level - 1) * 12}px` }}
                className="w-full text-left text-xs text-txt-secondary hover:text-primary hover:bg-hover py-1 pr-2 rounded-lg truncate transition"
              >
                {h.text}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Outgoing Links */}
      <div className="pt-3 border-t border-border">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-txt-muted uppercase tracking-wider mb-2">
          <ArrowUpRight className="w-3.5 h-3.5" /> 引用 / 出链 ({outgoingLinks.length})
        </div>
        {outgoingLinks.length === 0 ? (
          <div className="text-xs text-txt-muted pl-1">暂无出链</div>
        ) : (
          <div className="space-y-1">
            {outgoingLinks.map((lk) => (
              <button
                key={lk.target}
                type="button"
                onClick={() => onNavigateLink(lk)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-hover text-left transition"
              >
                {lk.kind === 'mindmap' ? (
                  <Network className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                ) : lk.kind === 'flowchart' ? (
                  <GitBranch className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                )}
                <span className="text-xs text-txt-secondary truncate">{lk.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Backlinks */}
      <div className="pt-3 border-t border-border">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-txt-muted uppercase tracking-wider mb-2">
          <Link2 className="w-3.5 h-3.5" /> 反向链接 ({backlinks.length})
        </div>
        {backlinks.length === 0 ? (
          <div className="text-xs text-txt-muted pl-1">暂无反向链接</div>
        ) : (
          <div className="space-y-1.5">
            {backlinks.map((bl) => (
              <button
                key={bl.sourcePath}
                type="button"
                onClick={() => onOpenNotePath(bl.sourcePath)}
                className="w-full p-2 rounded-xl bg-elevated/60 hover:bg-hover border border-border/60 text-left transition"
              >
                <div className="text-xs font-medium text-txt truncate">{bl.sourceTitle}</div>
                <div className="text-[11px] text-txt-muted line-clamp-2 mt-0.5">{bl.snippet}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};

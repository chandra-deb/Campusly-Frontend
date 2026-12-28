<script setup lang="ts">
import { computed } from 'vue';
import {
    parseMarkdown,
    type InlineRun,
    type MarkdownBlock,
} from '../utils/markdown';

/**
 * Lightweight markdown renderer for chat text.
 *
 * H5-focused: links navigate inside the current H5 app with uni.navigateTo.
 * This implementation may not work as-is in mini-app targets, which would need
 * platform-specific rich-text/link handling if this component is reused there.
 */
const props = withDefaults(
    defineProps<{
        content?: string;
        /** When set, @mentions in plain text are highlighted for human messages. */
        mentions?: string[] | null;
    }>(),
    {
        content: '',
        mentions: null,
    },
);

const blocks = computed<MarkdownBlock[]>(() =>
    parseMarkdown(props.content ?? '', {
        mentions: props.mentions ?? undefined,
    }),
);

interface InlineGroup {
    linkId: number | null;
    link: string | null;
    runs: InlineRun[];
}

function groupRuns(line: InlineRun[]): InlineGroup[] {
    const groups: InlineGroup[] = [];
    for (const run of line) {
        const previous = groups[groups.length - 1];
        if (run.linkId !== null && previous?.linkId === run.linkId) {
            previous.runs.push(run);
            continue;
        }
        groups.push({
            linkId: run.linkId,
            link: run.linkId !== null ? run.link : null,
            runs: [run],
        });
    }
    return groups;
}

function runClasses(run: InlineRun): string[] {
    const classes: string[] = [];
    if (run.bold) classes.push('md-strong');
    if (run.italic) classes.push('md-em');
    if (run.strike) classes.push('md-strike');
    if (run.code) classes.push('md-code-inline');
    if (run.mention === 'user') classes.push('md-mention');
    if (run.mention === 'agent') classes.push('md-mention', 'md-mention--agent');
    return classes;
}

function linkLabelClasses(run: InlineRun): string[] {
    return ['md-link-label', ...runClasses(run)];
}

function blockClasses(block: MarkdownBlock): string[] {
    const classes: string[] = ['md-block'];
    if (block.kind === 'paragraph') classes.push('md-paragraph');
    else if (block.kind === 'heading') classes.push('md-heading', `md-heading-${block.level}`);
    else if (block.kind === 'code') classes.push('md-code-block');
    else if (block.kind === 'hr') classes.push('md-hr');
    else if (block.kind === 'table') classes.push('md-table-wrap');
    if ((block.kind === 'paragraph' || block.kind === 'heading') && block.marker) {
        classes.push('md-list-item');
    }
    if (block.quoteDepth > 0) classes.push('md-quoted');
    if (block.indent > 0) classes.push(`md-indent-${Math.min(block.indent, 4)}`);
    return classes;
}

function openInternalLink(url: string | null): void {
    if (!url) return;
    uni.navigateTo({
        url,
        fail: () => {
            uni.showToast({ title: 'Unable to open link', icon: 'none' });
        },
    });
}
</script>

<template>
  <view class="md-body">
    <template v-for="(block, blockIndex) in blocks" :key="`md-block-${blockIndex}`">
      <view
        v-if="block.kind === 'paragraph' || block.kind === 'heading'"
        :class="blockClasses(block)"
      >
        <text v-if="block.marker" class="md-marker">{{ block.marker }}</text>
        <view class="md-block-content">
          <view
            v-for="(line, lineIndex) in block.lines"
            :key="`md-line-${blockIndex}-${lineIndex}`"
            class="md-line"
          >
            <template
              v-for="(group, groupIndex) in groupRuns(line)"
              :key="`md-group-${blockIndex}-${lineIndex}-${groupIndex}`"
            >
              <view
                v-if="group.link"
                class="md-link"
                role="button"
                tabindex="0"
                aria-label="Open link"
                @click.stop="openInternalLink(group.link)"
                @keydown.enter.stop.prevent="openInternalLink(group.link)"
                @keydown.space.stop.prevent="openInternalLink(group.link)"
              >
                <text
                  v-for="(run, runIndex) in group.runs"
                  :key="`md-run-${blockIndex}-${lineIndex}-${groupIndex}-${runIndex}`"
                  :class="linkLabelClasses(run)"
                >{{ run.text }}</text>
                <text class="md-link-arrow">›</text>
              </view>
              <template v-else>
                <text
                  v-for="(run, runIndex) in group.runs"
                  :key="`md-run-${blockIndex}-${lineIndex}-${groupIndex}-${runIndex}`"
                  :class="runClasses(run)"
                >{{ run.text }}</text>
              </template>
            </template>
          </view>
        </view>
      </view>

      <view v-else-if="block.kind === 'code'" :class="blockClasses(block)">
        <text class="md-code-text">{{ block.text }}</text>
      </view>

      <view v-else-if="block.kind === 'hr'" :class="blockClasses(block)" />

      <view v-else-if="block.kind === 'table'" :class="blockClasses(block)">
        <view class="md-table">
          <view
            v-for="(row, rowIndex) in block.rows"
            :key="`md-tr-${blockIndex}-${rowIndex}`"
            :class="['md-tr', { 'md-tr--head': row.header }]"
          >
            <view
              v-for="(cell, cellIndex) in row.cells"
              :key="`md-td-${blockIndex}-${rowIndex}-${cellIndex}`"
              class="md-td"
            >
              <template
                v-for="(group, groupIndex) in groupRuns(cell)"
                :key="`md-cell-group-${blockIndex}-${rowIndex}-${cellIndex}-${groupIndex}`"
              >
                <view
                  v-if="group.link"
                  class="md-link"
                  role="button"
                  tabindex="0"
                  aria-label="Open link"
                  @click.stop="openInternalLink(group.link)"
                  @keydown.enter.stop.prevent="openInternalLink(group.link)"
                  @keydown.space.stop.prevent="openInternalLink(group.link)"
                >
                  <text
                    v-for="(run, runIndex) in group.runs"
                    :key="`md-cell-run-${blockIndex}-${rowIndex}-${cellIndex}-${groupIndex}-${runIndex}`"
                    :class="linkLabelClasses(run)"
                  >{{ run.text }}</text>
                  <text class="md-link-arrow">›</text>
                </view>
                <template v-else>
                  <text
                    v-for="(run, runIndex) in group.runs"
                    :key="`md-cell-run-${blockIndex}-${rowIndex}-${cellIndex}-${groupIndex}-${runIndex}`"
                    :class="runClasses(run)"
                  >{{ run.text }}</text>
                </template>
              </template>
            </view>
          </view>
        </view>
      </view>
    </template>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.md-body {
  display: block;
  width: 100%;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
  word-break: break-word;
  overflow-wrap: anywhere;
  box-sizing: border-box;
}

.md-block {
  display: block;
  margin: 0 0 0.45em;
}

.md-block:last-child {
  margin-bottom: 0;
}

.md-list-item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.md-marker {
  flex: 0 0 auto;
  min-width: 16px;
  color: $chat-muted;
  font-weight: 600;
}

.md-block-content {
  flex: 1;
  min-width: 0;
}

.md-line {
  min-height: 1em;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.md-heading {
  margin: 0.55em 0 0.35em;
  font-weight: 700;
  line-height: 1.3;
  color: inherit;
}

.md-heading:first-child {
  margin-top: 0;
}

.md-heading-1 {
  font-size: 18px;
  line-height: 24px;
}

.md-heading-2 {
  font-size: 16px;
  line-height: 22px;
}

.md-heading-3 {
  font-size: 15px;
  line-height: 22px;
}

.md-heading-4,
.md-heading-5,
.md-heading-6 {
  font-size: 15px;
  line-height: 22px;
}

.md-strong {
  font-weight: 700;
}

.md-em {
  font-style: italic;
}

.md-strike {
  text-decoration: line-through;
}

.md-code-inline {
  padding: 1px 5px;
  border-radius: 6px;
  background: $chat-soft;
  font-family: $chat-mono;
  font-size: 12px;
  line-height: 16px;
  color: $chat-ink;
}

.md-code-block {
  max-width: 100%;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  overflow-x: auto;
  box-sizing: border-box;
}

.md-code-text {
  display: block;
  font-family: $chat-mono;
  font-size: 12px;
  line-height: 18px;
  color: $chat-ink;
  white-space: pre;
}

.md-quoted {
  padding: 8px 10px;
  border-radius: $chat-radius-sm;
  background: $chat-quote-bg;
  border: 1px solid $chat-quote-border;
  color: inherit;
  opacity: 0.96;
}

.md-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  min-height: 44px;
  margin: -6px 2px;
  padding: 0 10px;
  border: none;
  border-radius: $chat-radius-pill;
  background: transparent;
  color: $chat-brand-ink;
  font-family: inherit;
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  text-decoration: none;
  vertical-align: baseline;
  box-sizing: border-box;
  isolation: isolate;
  @include chat-focus-ring;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 6px;
    bottom: 6px;
    border-radius: $chat-radius-pill;
    background: $chat-blush;
    border: 1px solid $chat-blush-border;
    z-index: -1;
  }
}

.md-link:active {
  &::before {
    background: $chat-blush-subtle;
  }
}

.md-link-label {
  word-break: break-word;
}

.md-link-arrow {
  flex: 0 0 auto;
  font-size: 13px;
  line-height: 1;
}

.md-mention {
  color: var(--md-mention-color, #{$chat-brand-ink});
  font-weight: 600;
}

.md-mention--agent {
  color: var(--md-mention-agent-color, #{$chat-brand-ink});
}

.md-hr {
  height: 1px;
  margin: 0.6em 0;
  background: $chat-divider;
}

.md-table-wrap {
  max-width: 100%;
  overflow-x: auto;
}

.md-table {
  display: flex;
  flex-direction: column;
  min-width: 100%;
  border: 1px solid $chat-border;
  border-radius: $chat-radius-sm;
  overflow: hidden;
  box-sizing: border-box;
}

.md-tr {
  display: flex;
  align-items: stretch;
  border-bottom: 1px solid $chat-border;
}

.md-tr:last-child {
  border-bottom: 0;
}

.md-tr--head {
  background: $chat-soft;
  font-weight: 600;
}

.md-td {
  flex: 1 1 0;
  min-width: 96px;
  padding: 6px 8px;
  border-right: 1px solid $chat-border;
  font-size: 13px;
  line-height: 18px;
}

.md-td:last-child {
  border-right: 0;
}

.md-indent-1 {
  margin-left: 12px;
}

.md-indent-2 {
  margin-left: 24px;
}

.md-indent-3 {
  margin-left: 36px;
}

.md-indent-4 {
  margin-left: 48px;
}
</style>

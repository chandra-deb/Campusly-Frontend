import type { MemoryChoice } from '@/app/data/api/personal-assistant.api';

export const preferenceGroups = [
    { kind: 'format', label: 'List format', choices: [
        { value: 'bullets', label: 'Bullet points' }, { value: 'numbered', label: 'Numbered steps' },
    ] },
    { kind: 'detail', label: 'Level of detail', choices: [
        { value: 'concise', label: 'Concise' }, { value: 'expanded', label: 'Expanded' },
    ] },
    { kind: 'tone', label: 'Tone', choices: [
        { value: 'direct', label: 'Direct' }, { value: 'warm', label: 'Warm' },
    ] },
] as const;

export function preferenceLabel(item: MemoryChoice) {
    return preferenceGroups.find(group => group.kind === item.kind)?.choices.find(choice => choice.value === item.value)?.label
        ?? item.value;
}

/**
 * Special Check import helpers — pure, dependency-free functions shared by the
 * president import UI. Kept free of runtime `@/` imports and top-level package
 * imports so the Node `.test.mjs` harness can load this module directly.
 *
 * The actual file decoding (SheetJS) lives in `read-special-check-file.ts`.
 */

export type AttendanceCategory = 'full' | 'partial' | 'none';
export type AttendanceFilterOption = 'all' | AttendanceCategory;
export type MarkStatusFilter = 'all' | 'unmarked' | 'marked';

export interface ImportRow {
    /** University ID string — the value the manual-mark endpoint expects. */
    studentId: string;
    score: number | null;
    /** 1-based spreadsheet row number, for surfacing bad input to the user. */
    sourceRow: number;
}

export interface ImportCandidate extends ImportRow {
    name: string;
    department: string;
    attendance: AttendanceCategory | null;
    alreadyMarked: boolean;
}

export interface ImportFilters {
    attendance: AttendanceFilterOption;
    /** `null` disables score filtering; otherwise keep rows with score >= threshold. */
    scoreThreshold: number | null;
    markStatus: MarkStatusFilter;
}

const STUDENT_ID_HEADERS = new Set([
    'studentid', 'studentnumber', 'studentno', 'studentcode', 'studentregistrationnumber',
    'universityid', 'universitystudentid', 'universitynumber', 'id', 'registrationnumber',
    'regno', 'rollnumber', 'matriculationnumber', '学号', '学生id', '学生编号', '学生学号',
]);

const SCORE_HEADERS = new Set([
    'score', 'scores', 'scorevalue', 'grade', 'grades', 'mark', 'marks', 'points',
    'result', '成绩', '分数', '得分',
]);

function normalizeHeader(value: unknown): string {
    return String(value ?? '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '').trim();
}

export function detectStudentIdColumn(headers: string[]): number {
    const normalized = headers.map(normalizeHeader);
    const exact = normalized.findIndex((header) => STUDENT_ID_HEADERS.has(header));
    if (exact !== -1) return exact;
    return normalized.findIndex((header) =>
        (header.includes('student') || header.includes('university')) && header.includes('id'));
}

export function detectScoreColumn(headers: string[]): number {
    const normalized = headers.map(normalizeHeader);
    const exact = normalized.findIndex((header) => SCORE_HEADERS.has(header));
    if (exact !== -1) return exact;
    return normalized.findIndex((header) =>
        header.includes('score') || header.includes('grade') || header.includes('mark'));
}

export function normalizeStudentId(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') {
        return Number.isFinite(value) ? String(Math.round(value)) : '';
    }
    const text = String(value).trim();
    return /^\d+\.0+$/.test(text) ? text.replace(/\.0+$/, '') : text;
}

export function parseScore(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const numeric = typeof value === 'number'
        ? value
        : Number(String(value).replace(/,/g, '').trim());
    return Number.isFinite(numeric) ? numeric : null;
}

export function buildImportRows(matrix: unknown[][], idColumn: number, scoreColumn: number): ImportRow[] {
    const rows: ImportRow[] = [];
    const seen = new Set<string>();
    for (let index = 1; index < matrix.length; index += 1) {
        const cells = matrix[index];
        if (!Array.isArray(cells) || idColumn < 0 || idColumn >= cells.length) continue;
        const studentId = normalizeStudentId(cells[idColumn]);
        if (!studentId || seen.has(studentId)) continue;
        seen.add(studentId);
        rows.push({
            studentId,
            score: scoreColumn >= 0 && scoreColumn < cells.length ? parseScore(cells[scoreColumn]) : null,
            sourceRow: index + 1,
        });
    }
    return rows;
}

export interface ImportSummary {
    imported: number;
    marked: number;
    toMark: number;
}

export function summarizeImport(candidates: readonly ImportCandidate[]): ImportSummary {
    let marked = 0;
    for (const candidate of candidates) {
        if (candidate.alreadyMarked) marked += 1;
    }
    return { imported: candidates.length, marked, toMark: candidates.length - marked };
}

export function filterImportCandidates(candidates: ImportCandidate[], filters: ImportFilters): ImportCandidate[] {
    return candidates.filter((candidate) => {
        if (filters.attendance !== 'all' && candidate.attendance !== filters.attendance) return false;
        if (filters.scoreThreshold !== null
            && (candidate.score === null || candidate.score < filters.scoreThreshold)) return false;
        if (filters.markStatus === 'unmarked' && candidate.alreadyMarked) return false;
        if (filters.markStatus === 'marked' && !candidate.alreadyMarked) return false;
        return true;
    });
}

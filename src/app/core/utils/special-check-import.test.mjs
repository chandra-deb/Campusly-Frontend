import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectStudentIdColumn,
  detectScoreColumn,
  normalizeStudentId,
  parseScore,
  buildImportRows,
  filterImportCandidates,
  summarizeImport,
} from './special-check-import.ts';

test('student id column detection recognizes common headers case-insensitively', () => {
  assert.equal(detectStudentIdColumn(['Name', 'Student ID', 'Score']), 1);
  assert.equal(detectStudentIdColumn(['university_id', 'email', 'score']), 0);
  assert.equal(detectStudentIdColumn(['Student Number', 'name']), 0);
  assert.equal(detectStudentIdColumn(['Name', 'Department', 'Score']), -1);
});

test('score column detection recognizes score and grade headers', () => {
  assert.equal(detectScoreColumn(['Student ID', 'Score']), 1);
  assert.equal(detectScoreColumn(['id', 'GRADE', 'name']), 1);
  assert.equal(detectScoreColumn(['id', 'name']), -1);
});

test('student ids are normalized from numeric and padded spreadsheet cells', () => {
  assert.equal(normalizeStudentId(20230042), '20230042');
  assert.equal(normalizeStudentId('  STU-0042  '), 'STU-0042');
  assert.equal(normalizeStudentId('20230042.0'), '20230042');
  assert.equal(normalizeStudentId(''), '');
  assert.equal(normalizeStudentId(null), '');
});

test('scores are parsed as finite numbers or null', () => {
  assert.equal(parseScore('85'), 85);
  assert.equal(parseScore(85), 85);
  assert.equal(parseScore(' 92.5 '), 92.5);
  assert.equal(parseScore('N/A'), null);
  assert.equal(parseScore(''), null);
});

test('import rows skip blanks, map id/score, and dedupe by student id', () => {
  const matrix = [
    ['Student ID', 'Name', 'Score'],
    ['S1', 'Radha', '90'],
    ['', 'Blank', '70'],
    ['S2', 'Krishna Roy', ''],
    ['S1', 'Duplicate', '60'],
  ];
  assert.deepEqual(buildImportRows(matrix, 0, 2), [
    { studentId: 'S1', score: 90, sourceRow: 2 },
    { studentId: 'S2', score: null, sourceRow: 4 },
  ]);
});

test('import rows without a score column keep score null', () => {
  assert.deepEqual(
    buildImportRows([['Student ID', 'Name'], ['S1', 'Radha']], 0, -1),
    [{ studentId: 'S1', score: null, sourceRow: 2 }],
  );
});

const candidates = [
  { studentId: 'S1', score: 90, sourceRow: 2, name: 'Radha', department: 'CS', attendance: 'full', alreadyMarked: false },
  { studentId: 'S2', score: 70, sourceRow: 3, name: 'Krishna Roy', department: 'CS', attendance: 'partial', alreadyMarked: true },
  { studentId: 'S3', score: null, sourceRow: 4, name: 'Cara', department: 'EE', attendance: 'none', alreadyMarked: false },
];

test('mark status filter separates already marked and unmarked students', () => {
  const unmarked = filterImportCandidates(candidates, { attendance: 'all', scoreThreshold: null, markStatus: 'unmarked' });
  const marked = filterImportCandidates(candidates, { attendance: 'all', scoreThreshold: null, markStatus: 'marked' });
  assert.deepEqual(unmarked.map((c) => c.studentId), ['S1', 'S3']);
  assert.deepEqual(marked.map((c) => c.studentId), ['S2']);
});

test('attendance and score filters combine and exclude rows without a score', () => {
  const both = filterImportCandidates(candidates, { attendance: 'partial', scoreThreshold: 60, markStatus: 'all' });
  const scored = filterImportCandidates(candidates, { attendance: 'all', scoreThreshold: 60, markStatus: 'all' });
  assert.deepEqual(both.map((c) => c.studentId), ['S2']);
  assert.deepEqual(scored.map((c) => c.studentId), ['S1', 'S2']);
});

test('import summary counts total, marked and still-to-mark students', () => {
  assert.deepEqual(summarizeImport(candidates), { imported: 3, marked: 1, toMark: 2 });
  assert.deepEqual(summarizeImport([]), { imported: 0, marked: 0, toMark: 0 });
});

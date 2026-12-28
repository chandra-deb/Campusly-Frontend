import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpreadsheetFile } from './read-special-check-file.ts';

test('reads a CSV file into a header row and typed data rows', async () => {
  const csv = '\uFEFFStudent ID,Name,Score\n20230042,Radha,90\nS2,Krishna Roy,75\n';
  const file = new File([csv], 'students.csv', { type: 'text/csv' });
  const result = await readSpreadsheetFile(file);
  assert.deepEqual(result.headers, ['Student ID', 'Name', 'Score']);
  assert.deepEqual(result.rows, [
    [20230042, 'Radha', 90],
    ['S2', 'Krishna Roy', 75],
  ]);
});

test('rejects an empty spreadsheet with a clear error', async () => {
  const file = new File([''], 'empty.csv', { type: 'text/csv' });
  await assert.rejects(() => readSpreadsheetFile(file), /empty/i);
});

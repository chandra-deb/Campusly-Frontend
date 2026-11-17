/**
 * Browser-side CSV / Excel decoding for the president Special Check import.
 * SheetJS is imported statically: a dynamic import would create a second chunk,
 * which is invalid for the single-file `iife` output used by uni-app App-Plus.
 * Nothing here talks to a backend — the file is read entirely in the browser.
 */

import * as XLSX from 'xlsx';

export interface SpreadsheetData {
    headers: string[];
    rows: unknown[][];
}

export async function readSpreadsheetFile(file: File): Promise<SpreadsheetData> {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheetName = workbook.SheetNames[0];
    const sheet = sheetName ? workbook.Sheets[sheetName] : null;
    if (!sheet) {
        throw new Error('The file is empty or has no worksheet.');
    }
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        raw: true,
        defval: '',
    });
    const headers = (matrix[0] ?? []).map((value) => String(value ?? '').trim());
    if (matrix.length < 2 || headers.every((header) => !header)) {
        throw new Error('The file is empty or has no data rows.');
    }
    return { headers, rows: matrix.slice(1) };
}

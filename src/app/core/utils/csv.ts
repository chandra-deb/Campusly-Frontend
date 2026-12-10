export type CsvValue = string | number | boolean | null | undefined;
export type CsvRow = CsvValue[];

function escapeCsvValue(value: CsvValue): string {
    const text = String(value ?? '');
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(filename: string, rows: CsvRow[]): void {
    const csv = `\uFEFF${rows.map((row) => row.map(escapeCsvValue).join(',')).join('\r\n')}`;
    const safeName = `${filename.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'export'}.csv`;

    // #ifdef H5
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName;
    link.click();
    URL.revokeObjectURL(url);
    // #endif

    // #ifdef APP-PLUS
    if (typeof plus !== 'undefined' && plus.io?.resolveLocalFileSystemURL) {
        plus.io.resolveLocalFileSystemURL(
            '_doc/',
            (dirEntry) => {
                const directory = dirEntry as unknown as {
                    getFile: (
                        path: string,
                        flags: { create: boolean; exclusive: boolean },
                        onOk: (fileEntry: {
                            createWriter: (
                                onWriter: (writer: { onwriteend: (() => void) | null; write: (text: string) => void }) => void,
                                onErr?: () => void,
                            ) => void;
                            toLocalURL: () => string;
                        }) => void,
                        onErr?: () => void,
                    ) => void;
                };
                directory.getFile(
                    safeName,
                    { create: true, exclusive: false },
                    (fileEntry) => {
                        fileEntry.createWriter(
                            (writer) => {
                                writer.onwriteend = () => {
                                    const localPath = fileEntry.toLocalURL();
                                    plus.runtime.openFile(localPath, {}, () => {
                                        uni.showToast({ title: `Saved ${safeName}`, icon: 'none' });
                                    });
                                };
                                writer.write(csv);
                            },
                            () => {
                                uni.setClipboardData({ data: csv });
                            },
                        );
                    },
                    () => {
                        uni.setClipboardData({ data: csv });
                    },
                );
            },
            () => {
                uni.setClipboardData({ data: csv });
            },
        );
    } else if (typeof uni !== 'undefined' && typeof uni.setClipboardData === 'function') {
        uni.setClipboardData({ data: csv });
    }
    // #endif
}

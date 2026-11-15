import type { ObjectDirective } from 'vue';

/** Opt-in H5 keyboard semantics for uni-app custom button elements. */
const cleanup = new WeakMap<HTMLElement, () => void>();
export const vSocialControls: ObjectDirective<HTMLElement> = {
    mounted(root) {
        if (typeof window === 'undefined') return;
        let dialog: HTMLElement | null = null, previousFocus: HTMLElement | null = null;
        const focusables = (node: HTMLElement) => Array.from(node.querySelectorAll<HTMLElement>('[tabindex="0"],input:not([disabled]),textarea:not([disabled]),button:not([disabled])'));
        function update() {
            for (const el of Array.from(root.querySelectorAll<HTMLElement>('uni-button,button'))) {
                const disabled = el.hasAttribute('disabled');
                const tab = disabled ? '-1' : '0';
                if (el.getAttribute('tabindex') !== tab) el.setAttribute('tabindex', tab);
                if (el.getAttribute('role') !== 'button') el.setAttribute('role', 'button');
                if (el.getAttribute('aria-disabled') !== String(disabled)) el.setAttribute('aria-disabled', String(disabled));
            }
            const dialogs = Array.from(root.querySelectorAll<HTMLElement>('[role="dialog"]'));
            const next = dialogs[dialogs.length - 1] ?? null;
            if (next !== dialog) {
                if (!next) { previousFocus?.focus(); previousFocus = null; }
                else { previousFocus = document.activeElement as HTMLElement; focusables(next)[0]?.focus(); }
                dialog = next;
            }
        }
        function keydown(event: KeyboardEvent) {
            if (dialog && event.key === 'Escape') { const close = dialog.querySelector<HTMLElement>('[data-dialog-close]'); if (close) { event.preventDefault(); event.stopPropagation(); close.click(); return; } }
            if (dialog && event.key === 'Tab') {
                const controls = focusables(dialog), first = controls[0], last = controls[controls.length - 1];
                if (!controls.length) { event.preventDefault(); return; }
                if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
                else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
                return;
            }
            if (event.key !== 'Enter' && event.key !== ' ') return;
            const button = (event.target as HTMLElement)?.closest<HTMLElement>('uni-button');
            if (!button || !root.contains(button)) return;
            event.preventDefault(); event.stopPropagation();
            if (!button.hasAttribute('disabled')) button.click();
        }
        update();
        const observer = new MutationObserver(update);
        observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });
        root.addEventListener('keydown', keydown);
        cleanup.set(root, () => { observer.disconnect(); root.removeEventListener('keydown', keydown); if (dialog && previousFocus?.isConnected) previousFocus.focus(); });
    },
    unmounted(root) { cleanup.get(root)?.(); cleanup.delete(root); },
    getSSRProps: () => ({}),
};

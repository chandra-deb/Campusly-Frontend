const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const ACTIVATION_TIMEOUT_MS = 5000;

let registration: ServiceWorkerRegistration | null = null;
let lastUpdateCheckAt = 0;
let applyingUpdate = false;

function supportsServiceWorker(): boolean {
    return import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator;
}

async function activateWaitingWorker(reg: ServiceWorkerRegistration): Promise<void> {
    const waitingWorker = reg.waiting;

    if (!waitingWorker || applyingUpdate) {
        return;
    }

    applyingUpdate = true;

    try {
        await new Promise<void>((resolve, reject) => {
            let timeoutId: number | undefined;

            const cleanup = () => {
                waitingWorker.removeEventListener('statechange', handleStateChange);

                if (timeoutId !== undefined) {
                    window.clearTimeout(timeoutId);
                }
            };

            const handleStateChange = () => {
                if (waitingWorker.state === 'activated') {
                    cleanup();
                    resolve();
                } else if (waitingWorker.state === 'redundant') {
                    cleanup();
                    reject(new Error('Service worker became redundant while activating'));
                }
            };

            waitingWorker.addEventListener('statechange', handleStateChange);

            if (waitingWorker.state === 'activated') {
                cleanup();
                resolve();
                return;
            }

            timeoutId = window.setTimeout(() => {
                cleanup();
                reject(new Error('Timed out waiting for the service worker to activate'));
            }, ACTIVATION_TIMEOUT_MS);

            waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        });

        window.location.reload();
    } catch (error) {
        applyingUpdate = false;
        console.warn('[pwa] failed to activate the downloaded update', error);
    }
}

async function checkForUpdate(force = false): Promise<void> {
    if (!registration) {
        return;
    }

    const now = Date.now();

    if (!force && now - lastUpdateCheckAt < UPDATE_CHECK_INTERVAL_MS) {
        return;
    }

    lastUpdateCheckAt = now;

    try {
        // Only download the update here. It is activated on the next launch.
        await registration.update();
    } catch (error) {
        console.warn('[pwa] update check failed', error);
    }
}

async function registerServiceWorker(): Promise<void> {
    try {
        const baseUrl = import.meta.env.BASE_URL || '/';
        const reg = await navigator.serviceWorker.register(`${baseUrl}sw.js`, {
            scope: baseUrl,
            updateViaCache: 'none',
        });

        registration = reg;
        lastUpdateCheckAt = Date.now();

        // A build downloaded during a previous session is applied now, at launch.
        if (reg.waiting) {
            await activateWaitingWorker(reg);
            return;
        }

        reg.addEventListener('updatefound', () => {
            const installingWorker = reg.installing;

            if (!installingWorker) {
                return;
            }

            installingWorker.addEventListener('statechange', () => {
                if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    console.info('[pwa] update downloaded; it will apply on next launch');
                }
            });
        });

        void checkForUpdate(true);
    } catch (error) {
        console.warn('[pwa] service worker registration failed', error);
    }
}

export function bootstrapPwa(): void {
    if (!supportsServiceWorker()) {
        return;
    }

    void registerServiceWorker();

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            void checkForUpdate();
        }
    });
}

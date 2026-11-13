const AD_SCRIPT_URL = 'https://bicea.org/14/c1c9ae355a0bbceafd849826e8f8d8a7';

let adScriptLoaded = false;

export function loadAdsterraForTest() {
  if (!import.meta.env.DEV || typeof document === 'undefined' || !document.body) {
    console.log('[Adsterra] Not loaded: development mode or document body unavailable');
    return;
  }
  if (adScriptLoaded) {
    console.log('[Adsterra] Already loading or loaded');
    return;
  }

  adScriptLoaded = true;
  console.log('[Adsterra] Loading script...');

  const script = document.createElement('script');
  script.src = AD_SCRIPT_URL;
  script.async = true;
  script.dataset.cfasync = 'false';

  script.onload = () => {
    console.log('[Adsterra] Script loaded successfully');
  };

  script.onerror = () => {
    adScriptLoaded = false;
    console.warn('[Adsterra] Script failed to load');
  };

  document.body.appendChild(script);
}

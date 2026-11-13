const AD_SCRIPT_URL = 'https://bicea.org/14/c1c9ae355a0bbceafd849826e8f8d8a7';

let adScriptLoaded = false;

export function loadAdsterraForTest() {
  if (!import.meta.env.DEV || typeof document === 'undefined' || !document.body) return;
  if (adScriptLoaded) return;

  adScriptLoaded = true;

  const script = document.createElement('script');
  script.src = AD_SCRIPT_URL;
  script.async = true;
  script.dataset.cfasync = 'false';

  script.onerror = () => {
    adScriptLoaded = false;
    console.warn('Adsterra failed to load');
  };

  document.body.appendChild(script);
}

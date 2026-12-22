// Service Worker registration, offline indicator, Android install prompt, and iOS standalone detection

export function initPWA({ onToast }) {
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const headerInstallBtn = document.getElementById('headerInstallBtn');
  const settingsInstallBtn = document.getElementById('settingsInstallBtn');
  const androidInstallBox = document.getElementById('androidInstallBox');
  const iosInstallGuide = document.getElementById('iosInstallGuide');
  const pwaModeBadge = document.getElementById('pwaModeBadge');
  const pwaInstallDesc = document.getElementById('pwaInstallDesc');

  let deferredPrompt = null;

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  function updateOnlineStatus() {
    if (!statusDot || !statusText) return;
    const online = navigator.onLine;
    statusDot.classList.toggle('offline', !online);
    statusText.textContent = online ? 'Диск база (data/*.json)' : 'Нема врска со диск серверот';
  }

  window.addEventListener('online', () => {
    updateOnlineStatus();
    onToast?.('Врската со диск серверот е вратена.');
  });

  window.addEventListener('offline', () => {
    updateOnlineStatus();
    onToast?.('Врската со серверот е прекината — записите на диск бараат активен сервер.');
  });

  updateOnlineStatus();

  if (isStandalone) {
    pwaModeBadge.textContent = 'Инсталирана апликација';
    pwaInstallDesc.textContent = 'Апликацијата е веќе инсталирана на овој уред и стартува директно офлајн.';
    iosInstallGuide?.classList.add('hidden');
  } else {
    pwaModeBadge.textContent = 'Подготвена за инсталација';
  }

  // Android / Chromium beforeinstallprompt
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    headerInstallBtn?.classList.remove('hidden');
    androidInstallBox?.classList.remove('hidden');
  });

  async function triggerInstall() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    headerInstallBtn?.classList.add('hidden');
    androidInstallBox?.classList.add('hidden');
    if (outcome === 'accepted') {
      pwaModeBadge.textContent = 'Инсталирана апликација';
      onToast?.('Работен Календар е инсталиран на почетниот екран!');
    }
  }

  headerInstallBtn?.addEventListener('click', triggerInstall);
  settingsInstallBtn?.addEventListener('click', triggerInstall);

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    headerInstallBtn?.classList.add('hidden');
    androidInstallBox?.classList.add('hidden');
    pwaModeBadge.textContent = 'Инсталирана апликација';
    iosInstallGuide?.classList.add('hidden');
  });

  // Register Service Worker and auto-refresh when a new version takes control
  if ('serviceWorker' in navigator) {
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });

    window.addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
        reg.update().catch(() => {});
      } catch (err) {
        console.warn('Service Worker registration skipped/failed:', err);
      }
    });
  }
}

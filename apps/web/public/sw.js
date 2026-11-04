// Service worker mínimo: habilita la instalación como app. No cachea datos (turnos y datos personales siempre desde la red).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('fetch', () => {});

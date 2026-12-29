/**
 * Remove service workers antigos, que seguravam versões velhas do app. O dos
 * avisos fica: sem ele o celular para de receber push, e ele não guarda cache.
 */
export async function removeOldServiceWorkers() {
  if (!('serviceWorker' in navigator)) return;
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs
    .filter(r => !(r.active ?? r.waiting ?? r.installing)?.scriptURL.endsWith('/push-sw.js'))
    .map(r => r.unregister()));
}

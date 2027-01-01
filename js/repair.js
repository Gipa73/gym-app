/* Paracadute: se l'app non parte (file mancanti o versioni mescolate) mostra "Ripara l'app".
   La riparazione svuota solo la memoria offline: schede, progressi e i tuoi video restano. */
(function () {
    window.__gymRepair = function () {
        var jobs = [];
        try {
            if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
                jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
                    return Promise.all(rs.map(function (r) { return r.unregister(); }));
                }));
            }
            if (window.caches) {
                jobs.push(caches.keys().then(function (ks) {
                    return Promise.all(ks.map(function (k) { return caches.delete(k); }));
                }));
            }
        } catch (e) {}
        Promise.all(jobs).catch(function () {}).then(function () { location.reload(); });
    };
    function showRepair(detail) {
        if (window.__gymReady || document.getElementById('repairBox')) return;
        var box = document.createElement('div');
        box.id = 'repairBox';
        box.setAttribute('role', 'alert');
        box.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0a0a0a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:system-ui,sans-serif';
        box.innerHTML = '<div style="font-size:44px;margin-bottom:12px">🛠️</div>' +
            '<h2 style="color:#D4AF37;font-size:22px;margin:0 0 8px">L\'app non è partita</h2>' +
            '<p style="color:#aaa;font-size:14px;max-width:320px;margin:0 0 20px">Di solito succede dopo un aggiornamento. Tocca il pulsante: le tue schede, i progressi e i tuoi video restano salvati.</p>' +
            '<button id="repairBtn" style="background:#D4AF37;color:#000;border:0;border-radius:999px;padding:14px 28px;font-weight:700;font-size:16px">Ripara l\'app</button>' +
            '<p style="color:#555;font-size:11px;margin-top:18px;max-width:320px;word-break:break-word">' + (detail || '') + '</p>';
        document.body.appendChild(box);
        document.getElementById('repairBtn').onclick = function () { this.textContent = 'Riparazione...'; window.__gymRepair(); };
    }
    window.addEventListener('error', function (e) {
        if (window.__gymReady) return;
        var msg = (e && e.message) ? e.message : ('File non caricato: ' + ((e && e.target && (e.target.src || e.target.href)) || ''));
        setTimeout(function () { showRepair(msg); }, 300);
    }, true);
    window.addEventListener('load', function () {
        setTimeout(function () { showRepair('Avvio non completato'); }, 4000);
    });
})();

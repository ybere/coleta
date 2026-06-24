/* chrome.js — injeta a status bar (iOS/Android) de forma consistente.
   Uso: <div class="statusbar [on-brand]" data-statusbar></div>
   Plataforma lida de <body data-platform="ios|android"> (default ios). */
(function () {
  var qp = new URLSearchParams(location.search);
  var platform = (qp.get('p') || document.body.getAttribute('data-platform') || 'ios').toLowerCase();
  if (platform === 'android') document.body.classList.add('plat-android');
  var time = document.body.getAttribute('data-time') || '9:41';

  var signal = '<svg width="19" height="12" viewBox="0 0 19 12" fill="currentColor" aria-hidden="true"><rect x="0" y="7.5" width="3.2" height="4.5" rx="1"/><rect x="5.2" y="5" width="3.2" height="7" rx="1"/><rect x="10.4" y="2.5" width="3.2" height="9.5" rx="1"/><rect x="15.6" y="0" width="3.2" height="12" rx="1"/></svg>';
  var wifi = '<svg width="17" height="12" viewBox="0 0 16 12" fill="currentColor" aria-hidden="true"><path d="M8 11.6 5.6 9a3.4 3.4 0 0 1 4.8 0L8 11.6Z"/><path d="M8 6.1c1.7 0 3.2.6 4.4 1.7l1.3-1.4A8.6 8.6 0 0 0 8 4 8.6 8.6 0 0 0 2.3 6.4l1.3 1.4A6.4 6.4 0 0 1 8 6.1Z"/><path d="M8 .6A12.3 12.3 0 0 0 .3 3.3L1.6 4.7A10.4 10.4 0 0 1 8 2.5c2.5 0 4.7.8 6.4 2.2l1.3-1.4A12.3 12.3 0 0 0 8 .6Z"/></svg>';
  var battery = '<svg width="27" height="13" viewBox="0 0 27 13" fill="none" aria-hidden="true"><rect x="0.5" y="0.7" width="22" height="11.6" rx="3.4" stroke="currentColor" stroke-opacity="0.4"/><rect x="2" y="2.2" width="17.5" height="8.6" rx="2" fill="currentColor"/><path d="M24.6 4.3v4.4c1-.4 1-4 0-4.4Z" fill="currentColor" fill-opacity="0.5"/></svg>';

  document.querySelectorAll('[data-statusbar]').forEach(function (el) {
    if (platform === 'android') {
      el.classList.add('android');
      el.innerHTML = '<span class="sb-time num">' + time + '</span>' +
        '<span class="sb-icons">' + wifi + signal + battery + '</span>';
    } else {
      el.innerHTML = '<span class="sb-time num">' + time + '</span>' +
        '<span class="sb-icons">' + signal + wifi + battery + '</span>';
    }
  });

  /* Papel do usuário: 'admin' (admin, ou admin+motorista) vê a aba Painel;
     'motorista' (motorista puro) não enxerga a gestão. Default: admin. */
  try {
    var papel = localStorage.getItem('coleta.papel') || 'admin';
    if (papel === 'motorista') {
      document.querySelectorAll('.tabbar a.tab').forEach(function (a) {
        if ((a.getAttribute('href') || '').indexOf('13-painel') !== -1) a.style.display = 'none';
      });
    }
  } catch (e) {}
})();

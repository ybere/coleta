/* shell.js — comportamento compartilhado do web admin (Central de comando).
   - drawer da sidebar no mobile
   - command palette de busca global (Ctrl/Cmd+K)
   - seletor de empresa (so aparece com 2+ empresas)
   - toast utilitario (window.toast)
   - marca o item de navegacao ativo pelo arquivo atual */
(function () {
  var body = document.body;
  var LS = window.localStorage;
  window.ui = {
    openNav: function () { body.classList.add('nav-open'); },
    closeNav: function () { body.classList.remove('nav-open'); }
  };

  // ---------- hamburguer (mobile) + drawer ----------
  // O toggle do burger e o fechar-no-scrim ficam inline no HTML (onclick) para
  // funcionarem mesmo quando o shell, carregado via document.write, nao executa
  // no preview. Aqui o shell apenas complementa: Esc fecha o drawer.
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') window.ui.closeNav(); });

  // marca o nav-item correspondente ao arquivo atual (fallback ao data-active do markup)
  var currentFile = (location.pathname.split('/').pop() || 'painel-web.html');
  try {
    document.querySelectorAll('.nav .nav-item').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (href === currentFile) a.classList.add('active');
      // tooltip quando a nav esta colapsada (texto = rotulo do item)
      if (!a.getAttribute('title')) a.setAttribute('title', (a.textContent || '').trim());
    });
  } catch (e) {}

  // fecha o drawer ao navegar para uma secao (mobile)
  document.querySelectorAll('.nav .nav-item').forEach(function (a) {
    a.addEventListener('click', function () { window.ui.closeNav(); });
  });

  // ---------- toast ----------
  window.toast = function (msg) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(window.__toastT);
    window.__toastT = setTimeout(function () { t.classList.remove('show'); }, 1900);
  };

  var topbar = document.querySelector('.topbar');

  // ---------- remove o perfil do usuario da top bar (fica so na nav lateral) ----------
  var tbUser = document.querySelector('.topbar .tb-user');
  if (tbUser) tbUser.remove();

  // ---------- seletor de empresa ----------
  // Trocar por 1 so item esconde o seletor automaticamente — a identidade da empresa
  // permanece visivel no rodape da nav e no conteudo, entao nada parece faltar na UI.
  var COMPANIES = [
    { id: 'boaserra', name: 'Laticínio Boa Serra', short: 'Boa Serra', sub: 'Boa Serra · MG', initials: 'BS', color: 'var(--brand)' },
    { id: 'valeverde', name: 'Cooperativa Vale Verde', short: 'Vale Verde', sub: 'Três Pontas · MG', initials: 'VV', color: 'oklch(55% 0.13 250)' }
  ];

  var company = document.querySelector('.tb-company');
  if (company) {
    if (COMPANIES.length < 2) {
      // empresa unica: o controle de troca nao faz sentido -> removido sem deixar lacuna.
      company.setAttribute('hidden', '');
    } else {
      var savedId = LS.getItem('shell.companyId') || COMPANIES[0].id;
      var cnEl = company.querySelector('.cn');
      var dotEl = company.querySelector('.dot2');
      var sfSub = document.querySelector('.side-foot .sf-s');

      // Prefere o menu estático do markup: chrome injetado via JS fica em branco
      // no preview, entao o shell apenas "enhance" o que ja existe no HTML.
      // Mantem o build por JS como fallback caso a pagina nao traga o menu.
      var menu = company.querySelector('.menu');
      if (!menu) {
        menu = document.createElement('div');
        menu.className = 'menu';
        menu.setAttribute('role', 'menu');
        var ckSvg = '<svg class="mck" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
        menu.innerHTML = '<div class="mh">Trocar de empresa</div>' + COMPANIES.map(function (c) {
          return '<button type="button" class="mi" role="menuitemradio" data-id="' + c.id + '">' +
            '<span class="mlogo" style="background:' + c.color + '">' + c.initials + '</span>' +
            '<span class="mm"><span class="mt">' + c.name + '</span><span class="msub">' + c.sub + '</span></span>' +
            ckSvg + '</button>';
        }).join('');
        company.appendChild(menu);
      }

      function applyCompany(id, announce) {
        var c = COMPANIES.filter(function (x) { return x.id === id; })[0] || COMPANIES[0];
        if (cnEl) cnEl.textContent = c.name;
        if (dotEl) dotEl.style.background = c.color;
        if (sfSub) sfSub.textContent = 'Admin · ' + c.short;
        menu.querySelectorAll('.mi').forEach(function (b) {
          b.setAttribute('aria-current', b.getAttribute('data-id') === c.id ? 'true' : 'false');
        });
        LS.setItem('shell.companyId', c.id);
        if (announce) window.toast('Empresa alterada para ' + c.name);
      }
      applyCompany(savedId, false);

      company.setAttribute('role', 'button');
      company.setAttribute('tabindex', '0');
      company.setAttribute('aria-haspopup', 'menu');
      function openMenu() { company.classList.add('open'); menu.classList.add('open'); company.setAttribute('aria-expanded', 'true'); }
      function closeMenu() { company.classList.remove('open'); menu.classList.remove('open'); company.setAttribute('aria-expanded', 'false'); }
      function toggleMenu() { (menu.classList.contains('open') ? closeMenu : openMenu)(); }

      company.addEventListener('click', function (e) { if (e.target.closest('.mi')) return; toggleMenu(); });
      company.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleMenu(); }
        if (e.key === 'Escape') closeMenu();
      });
      menu.querySelectorAll('.mi').forEach(function (b) {
        b.addEventListener('click', function () { applyCompany(b.getAttribute('data-id'), true); closeMenu(); });
      });
      document.addEventListener('click', function (e) { if (!company.contains(e.target)) closeMenu(); });
    }
  }

  // ---------- command palette (busca global, Ctrl/Cmd+K) ----------
  (function () {
    // base de exemplo — cada registro e pesquisavel por TODOS os seus campos
    var DATA = [
      { type: 'Produtor', t: 'João Mendes', key: 'P-012', href: 'produtores.html', f: ['Sítio Boa Vista', 'Boa Serra', 'Rota Terça · Sul', '(35) 99812-4471', '120 L/dia'] },
      { type: 'Produtor', t: 'Maria Aparecida', key: 'P-018', href: 'produtores.html', f: ['Fazenda Três Irmãos', 'Cristais', 'Rota Segunda · Norte', '(35) 99744-2210', '210 L/dia'] },
      { type: 'Produtor', t: 'Sebastião Rocha', key: 'P-031', href: 'produtores.html', f: ['Sítio Bom Retiro', 'Boa Serra', 'Rota Terça · Sul', '(35) 99650-1188', '85 L/dia'] },
      { type: 'Produtor', t: 'Geraldo Pinto', key: 'P-044', href: 'produtores.html', f: ['Fazenda Santa Rita', 'Aguanil', 'Rota Sexta · Leste', '(35) 99533-0072', '160 L/dia'] },
      { type: 'Produtor', t: 'João Batista', key: 'P-051', href: 'produtores.html', f: ['Sítio Esperança', 'Aguanil', 'Rota Sexta · Leste', '(35) 99820-3310', '95 L/dia'] },
      { type: 'Rota', t: 'Rota Terça · Sul', key: 'R-01', href: 'rotas.html', f: ['Antônio Silva', '14 paradas', 'Boa Serra', 'em andamento'] },
      { type: 'Rota', t: 'Rota Segunda · Norte', key: 'R-02', href: 'rotas.html', f: ['Carla Nunes', '16 paradas', 'Cristais', 'finalizada'] },
      { type: 'Rota', t: 'Rota Sexta · Leste', key: 'R-03', href: 'rotas.html', f: ['Sexta-feira', '11 paradas', 'Aguanil', 'reaberta'] },
      { type: 'Motorista', t: 'Antônio Silva', key: 'M-01', href: 'equipe.html', f: ['Rota Terça · Sul', '(35) 99811-7766', 'Admin', 'Boa Serra'] },
      { type: 'Motorista', t: 'Carla Nunes', key: 'M-02', href: 'equipe.html', f: ['Rota Segunda · Norte', '(35) 99700-5521', 'Motorista', 'Cristais'] },
      { type: 'Usuário', t: 'João Mendes', key: 'U-07', href: 'equipe.html', f: ['Motorista', 'joao.mendes@boaserra.com', 'Rota Terça · Sul', 'ativo'] },
      { type: 'Usuário', t: 'Antônio Silva', key: 'U-01', href: 'equipe.html', f: ['Admin', 'antonio@boaserra.com', 'Boa Serra', 'ativo'] },
      { type: 'Localidade', t: 'Boa Serra', key: 'L-01', href: 'localidades.html', f: ['MG', '18 produtores', 'Rota Terça · Sul'] },
      { type: 'Localidade', t: 'Cristais', key: 'L-02', href: 'localidades.html', f: ['MG', '12 produtores', 'Rota Segunda · Norte'] },
      { type: 'Localidade', t: 'Aguanil', key: 'L-03', href: 'localidades.html', f: ['MG', '9 produtores', 'Rota Sexta · Leste', 'João Batista'] }
    ];
    var ICON = {
      Produtor: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c0 0-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11Z"/></svg>',
      Rota: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="2.4"/><circle cx="18" cy="5" r="2.4"/><path d="M8.4 19H14a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8h5.6"/></svg>',
      Motorista: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 12 0v1"/></svg>',
      'Usuário': '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 12 0v1"/></svg>',
      Localidade: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>'
    };
    var ICCLASS = { Rota: 'r-rota', Motorista: 'r-motorista', 'Usuário': 'r-motorista', Localidade: 'r-localidade' };

    // normaliza: minusculas + remove acentos varrendo os code points (faixa 0x300..0x36f).
    function norm(s) {
      s = (s || '').toString().toLowerCase().normalize('NFD');
      var out = '';
      for (var i = 0; i < s.length; i++) {
        var cc = s.charCodeAt(i);
        if (cc < 0x300 || cc > 0x36f) out += s.charAt(i);
      }
      return out;
    }
    DATA.forEach(function (r) { r._blob = norm([r.type, r.t, r.key].concat(r.f).join(' ')); });

    // --- overlay da palette (anexado ao body) ---
    var isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
    var pscrim = document.createElement('div');
    pscrim.className = 'cmdk-scrim';
    var box = document.createElement('div');
    box.className = 'cmdk';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Busca');
    box.innerHTML =
      '<div class="cmdk-head">' +
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>' +
        '<input type="text" autocomplete="off" spellcheck="false" placeholder="Buscar produtor, rota, motorista, usuário ou localidade…" />' +
        '<kbd>Esc</kbd>' +
      '</div>' +
      '<div class="cmdk-results" role="listbox"></div>';
    document.body.appendChild(pscrim);
    document.body.appendChild(box);
    var input = box.querySelector('input');
    var resultsEl = box.querySelector('.cmdk-results');
    var cursor = -1;

    function hi(text, q) {
      if (!q) return text;
      var i = norm(text).indexOf(q);
      if (i < 0) return text;
      return text.slice(0, i) + '<mark>' + text.slice(i, i + q.length) + '</mark>' + text.slice(i + q.length);
    }

    function render(q) {
      var nq = norm((q || '').trim());
      cursor = -1;
      if (!nq) {
        resultsEl.innerHTML = '<div class="search-empty">Digite para buscar produtores, rotas, motoristas, usuários ou localidades.</div>';
        return;
      }
      var results = DATA.filter(function (r) { return r._blob.indexOf(nq) >= 0; }).slice(0, 16);
      if (!results.length) {
        resultsEl.innerHTML = '<div class="search-empty">Nada encontrado para <b>' + q.replace(/</g, '&lt;') + '</b><br>Tente um produtor, rota, motorista, usuário, localidade ou telefone.</div>';
        return;
      }
      var groups = {}, order = [];
      results.forEach(function (r) { if (!groups[r.type]) { groups[r.type] = []; order.push(r.type); } groups[r.type].push(r); });
      var idx = 0, html = '';
      order.forEach(function (type) {
        html += '<div class="search-grp">' + type + '</div>';
        groups[type].forEach(function (r) {
          var matched = r.f.filter(function (v) { return norm(v).indexOf(nq) >= 0; })[0];
          var sub = (matched && norm(r.t).indexOf(nq) < 0) ? matched : r.f.join(' · ');
          html += '<button type="button" class="s-res" data-i="' + idx + '" data-href="' + r.href + '" role="option">' +
            '<span class="sr-ic ' + (ICCLASS[r.type] || '') + '">' + (ICON[r.type] || '') + '</span>' +
            '<span class="sr-m"><span class="sr-t">' + hi(r.t, nq) + '</span><span class="sr-s">' + sub + '</span></span>' +
            '<span class="sr-k">' + r.key + '</span></button>';
          idx++;
        });
      });
      resultsEl.innerHTML = html;
      resultsEl.querySelectorAll('.s-res').forEach(function (el) {
        el.addEventListener('click', function () { go(el.getAttribute('data-href'), el.querySelector('.sr-t').textContent); });
      });
    }

    function go(href, label) { close(); window.toast('Abrindo: ' + label); setTimeout(function () { location.href = href; }, 180); }

    // rolagem manual do item ativo (evita scrollIntoView, que pode quebrar o preview)
    function scrollToCur(el) {
      if (!el) return;
      var top = el.offsetTop, h = el.offsetHeight, c = resultsEl;
      if (top < c.scrollTop) c.scrollTop = top;
      else if (top + h > c.scrollTop + c.clientHeight) c.scrollTop = top + h - c.clientHeight;
    }
    function move(d) {
      var els = resultsEl.querySelectorAll('.s-res'); if (!els.length) return;
      cursor = (cursor + d + els.length) % els.length;
      els.forEach(function (e, i) { e.classList.toggle('cur', i === cursor); });
      scrollToCur(els[cursor]);
    }

    function isOpen() { return box.classList.contains('open'); }
    function open() {
      pscrim.classList.add('open'); box.classList.add('open');
      input.value = ''; render('');
      setTimeout(function () { input.focus(); }, 20);
    }
    function close() { pscrim.classList.remove('open'); box.classList.remove('open'); }

    input.addEventListener('input', function () { render(input.value); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') {
        var els = resultsEl.querySelectorAll('.s-res'); if (!els.length) return;
        var el = (cursor >= 0 ? els[cursor] : els[0]);
        go(el.getAttribute('data-href'), el.querySelector('.sr-t').textContent);
      } else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    pscrim.addEventListener('click', close);

    // lançador na top bar
    var btn = document.getElementById('cmdkBtn');
    if (btn) {
      btn.addEventListener('click', open);
      var k = btn.querySelector('kbd');
      if (k && isMac) k.textContent = '⌘ K';
    }

    // atalho global Ctrl/Cmd+K (e "/" para abrir quando nao estiver digitando)
    document.addEventListener('keydown', function (e) {
      var key = (e.key || '').toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        isOpen() ? close() : open();
      }
    });
  })();
})();

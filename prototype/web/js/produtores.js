// Página de Produtores — busca na tabela + modal de criação/edição
  // ---- busca (filtra as linhas da tabela) ----
  function filtrarProdutores(){
    var q = (document.getElementById('prodBusca').value || '').toLowerCase().trim();
    var visiveis = 0;
    document.querySelectorAll('#prodTbody tr').forEach(function (tr) {
      var ok = !q || tr.textContent.toLowerCase().indexOf(q) >= 0;
      tr.style.display = ok ? '' : 'none';
      if (ok) visiveis++;
    });
    document.getElementById('prodVazio').style.display = visiveis ? 'none' : 'block';
  }

  // ---- modal de produtor (criação + edição) ----
  var prodMode = 'novo';
  function openProd(){ document.getElementById('prodScrim').classList.add('open'); document.getElementById('prodModal').classList.add('open'); setTimeout(function(){ document.getElementById('prodNome').focus(); }, 60); }
  function fecharProd(){ document.getElementById('prodScrim').classList.remove('open'); document.getElementById('prodModal').classList.remove('open'); }
  function setProd(d){
    document.getElementById('prodNome').value = d.nome || '';
    var sel = document.getElementById('prodLoc'), achou = false;
    if (d.loc){ for (var i = 0; i < sel.options.length; i++){ if (sel.options[i].text === d.loc){ sel.selectedIndex = i; achou = true; break; } } }
    if (!achou) sel.selectedIndex = 0;
    document.getElementById('prodTel').value = d.tel || '';
    document.getElementById('prodAtivo').checked = d.ativo !== false;
  }
  function abrirProd(){
    prodMode = 'novo';
    setProd({ nome:'', loc:'', tel:'', ativo:true });
    document.getElementById('prodTitle').textContent = 'Novo produtor';
    document.getElementById('prodSave').textContent = 'Salvar produtor';
    openProd();
  }
  function editarProd(btn){
    prodMode = 'editar';
    var tr = btn.closest('tr');
    var elN = tr.querySelector('.t-strong'), elL = tr.querySelector('[data-label="Localidade"]');
    setProd({
      nome: elN ? elN.textContent.trim() : '',
      loc:  elL ? elL.textContent.trim() : '',
      tel:  '',
      ativo: !!tr.querySelector('.badge.ok')
    });
    document.getElementById('prodTitle').textContent = 'Editar produtor';
    document.getElementById('prodSave').textContent = 'Salvar alterações';
    openProd();
  }
  function salvarProd(){
    var nome = document.getElementById('prodNome').value.trim();
    if (!nome){ document.getElementById('prodNome').focus(); window.toast('Informe o nome do produtor'); return; }
    fecharProd();
    window.toast(prodMode === 'editar' ? 'Produtor atualizado' : 'Produtor salvo');
  }

  // ligações
  document.getElementById('prodBusca').addEventListener('input', filtrarProdutores);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharProd(); });

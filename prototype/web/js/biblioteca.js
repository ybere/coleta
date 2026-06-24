// Enviar (modal)
  function abrirEnviar(){ document.getElementById('enviarScrim').classList.add('open'); document.getElementById('enviarModal').classList.add('open'); }
  function fecharEnviar(){ document.getElementById('enviarScrim').classList.remove('open'); document.getElementById('enviarModal').classList.remove('open'); }
  function confirmarEnviar(){ fecharEnviar(); window.toast('Enviar vídeo do celular (protótipo)'); }

  // Ver vídeo
  function verVideo(){ window.toast('Pré-visualização do vídeo (protótipo)'); }

  // Menu kebab por card
  function fecharMenus(){ document.querySelectorAll('.vpop.open').forEach(function(p){ p.classList.remove('open'); }); }
  function toggleMenu(btn){
    var pop = btn.parentElement.querySelector('.vpop');
    var open = pop.classList.contains('open');
    fecharMenus();
    if(!open) pop.classList.add('open');
    event.stopPropagation();
  }
  function acaoMenu(btn, msg){ fecharMenus(); window.toast(msg); event.stopPropagation(); }
  document.addEventListener('click', fecharMenus);

  // Busca local no acervo
  var busca = document.getElementById('busca');
  busca.addEventListener('input', function(){
    var q = this.value.trim().toLowerCase();
    var n = 0;
    document.querySelectorAll('#grid .vcard').forEach(function(c){
      var hit = c.dataset.name.indexOf(q) !== -1;
      c.style.display = hit ? '' : 'none';
      if(hit) n++;
    });
    document.getElementById('vazio').style.display = n ? 'none' : 'block';
  });

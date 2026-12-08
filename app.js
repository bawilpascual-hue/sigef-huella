// SIGEF BAWIL · F982: aprobar por Telegram con la huella del teléfono (mini app de Telegram).
// Esta página es pública y no guarda nada ni lleva claves: solo pasa datos entre Telegram y el programa de Google
// (el buzón), y la caja de SIGEF revisa todo con la llave del bot, que nunca sale de la caja.
//   ?a=TOKEN&s=PROGRAMA  -> aprobar una solicitud (huella; si no hay huella, el PIN)
//   ?v=CODIGO&s=PROGRAMA -> activar la huella en este teléfono
(function () {
  'use strict';
  var tg = window.Telegram && window.Telegram.WebApp;
  var q = new URLSearchParams(location.search);
  var programa = q.get('s') || '';
  var token = (q.get('a') || '').replace(/[^a-f0-9]/g, '').substring(0, 40);
  var codigo = (q.get('v') || '').replace(/[^a-f0-9]/g, '').substring(0, 40);
  var $ = function (id) { return document.getElementById(id); };
  var listo = false;

  function ver(id, si) { $(id).classList.toggle('oculto', !si); }
  function aviso(t, clase) { var a = $('aviso'); a.textContent = t || ''; a.className = 's ' + (clase || ''); }
  function titulo(t) { $('titulo').textContent = t; }
  function terminar(t, sub, clase) {
    listo = true;
    titulo(t);
    ['doc', 'zona', 'zact'].forEach(function (z) { ver(z, false); });
    aviso(sub || '', clase);
    if (tg && tg.HapticFeedback) try { tg.HapticFeedback.notificationOccurred(clase === 'mal' ? 'error' : 'success'); } catch (x) {}
  }

  // Solo se habla con un programa de Google (Apps Script): nada de mandar datos a otro lado
  function programaBien(u) {
    return /^https:\/\/script\.google\.com\/(macros|a\/macros\/[A-Za-z0-9.\-]+)\/s\/[A-Za-z0-9_\-]+\/exec$/.test(u);
  }

  // Como texto simple (sin pedir permiso previo al navegador); Google contesta con permiso para leerlo
  function pedir(datos) {
    return fetch(programa, { method: 'POST', body: JSON.stringify(datos), redirect: 'follow', credentials: 'omit', cache: 'no-store' })
      .then(function (r) { return r.json(); });
  }

  function error(e) {
    if (e === 'vencido') return 'Este enlace ya venció. Que te lo pidan otra vez desde la caja.';
    if (e === 'usado') return 'Este enlace ya se usó o no es válido. Cada uno sirve una sola vez.';
    if (e === 'pin') return 'Falta tu PIN.';
    return 'No se pudo. Revisa el internet y prueba otra vez.';
  }

  function hex(n) {
    var b = new Uint8Array(n);
    crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  var bm = tg && tg.BiometricManager;
  function iniciarHuella(cb) {
    if (!tg || !bm || !tg.isVersionAtLeast || !tg.isVersionAtLeast('7.2')) { cb(false); return; }
    try { bm.init(function () { cb(!!bm.isBiometricAvailable); }); } catch (x) { cb(false); }
  }

  if (tg) { try { tg.ready(); tg.expand(); } catch (x) {} }
  var init = tg ? (tg.initData || '') : '';

  if (!programaBien(programa) || (!token && !codigo)) { terminar('Enlace no válido', 'Pide uno nuevo desde la caja.', 'mal'); return; }

  // ---------- Aprobar ----------
  function mandar(datos, siBien) {
    ['huella', 'conpin', 'usarpin', 'negar'].forEach(function (b) { $(b).disabled = true; });
    aviso('Enviando…');
    pedir(datos).then(function (r) {
      if (r && r.ok) { siBien(); return; }
      var e = r && r.error;
      if (e === 'vencido' || e === 'usado') terminar(error(e), '', 'mal');
      else { aviso(error(e), 'mal'); ['huella', 'conpin', 'usarpin', 'negar'].forEach(function (b) { $(b).disabled = false; }); }
    }).catch(function () {
      aviso(error(''), 'mal');
      ['huella', 'conpin', 'usarpin', 'negar'].forEach(function (b) { $(b).disabled = false; });
    });
  }

  function verPin(porque) {
    ver('zpin', true); ver('usarpin', false);
    if (porque) $('pintexto').textContent = porque + ' Tu PIN (el mismo de la caja):';
    try { $('pin').focus(); } catch (x) {}
  }

  function aprobar() {
    pedir({ op: 'ver', a: token }).then(function (p) {
      if (!p || !p.ok) { terminar(error(p && p.error), '', 'mal'); return; }
      $('negocio').textContent = p.negocio || '';
      titulo(p.titulo || 'Autorizar');
      $('quien').textContent = (p.para || '') + ': ' + (p.quien || '') + ' te pide esta autorización. Mira bien qué es antes de aprobar.';
      $('doc').textContent = p.texto || '';
      ver('doc', true); ver('zona', true);
      ver('huella', false); ver('usarpin', false);
      // Sin los datos de Telegram la caja no acepta nada de aquí: no se pide el PIN (que nadie lo escriba en un enlace falso)
      if (!init) { terminar('Abre esto desde Telegram', 'Toca «🔐 Aprobar con huella» en el mensaje del bot, en tu teléfono, o usa «✍️ Abrir para autorizar».', 'mal'); return; }
      iniciarHuella(function (hay) {
        if (p.hu && hay && bm.isAccessGranted && bm.isBiometricTokenSaved) { ver('huella', true); ver('usarpin', true); }
        else verPin(p.hu ? 'La huella no está lista en este teléfono.' : 'No tienes la huella activada.');
      });
    }).catch(function () { terminar('No se pudo abrir', 'Revisa el internet y abre el botón otra vez. Si sigue, usa «Abrir para autorizar».', 'mal'); });

    $('huella').addEventListener('click', function () {
      if (listo) return;
      try {
        bm.authenticate({ reason: 'Aprobar la autorización de SIGEF BAWIL' }, function (ok, bio) {
          if (!ok || !/^[a-f0-9]{64}$/.test(bio || '')) { verPin('La huella no pasó.'); return; }
          mandar({ op: 'responder', a: token, metodo: 'HUELLA', init: init, bio: bio },
            function () { terminar('Listo: mandado con tu huella', 'La caja lo revisa y sigue sola. Ya puedes cerrar.', 'bien'); });
        });
      } catch (x) { verPin('La huella no anda en este teléfono.'); }
    });
    $('usarpin').addEventListener('click', function () { verPin(''); });
    $('conpin').addEventListener('click', function () {
      if (listo) return;
      var pin = $('pin').value;
      if (!pin) { aviso('Escribe tu PIN para aprobar.', 'mal'); return; }
      mandar({ op: 'responder', a: token, metodo: 'PIN', pin: pin, init: init },
        function () { $('pin').value = ''; terminar('Listo: mandado con tu PIN', 'La caja revisa tu PIN y sigue sola. Ya puedes cerrar.', 'bien'); });
    });
    $('negar').addEventListener('click', function () {
      if (listo) return;
      var si = function (ok) {
        if (ok) mandar({ op: 'responder', a: token, metodo: 'NEGAR' }, function () { terminar('Listo: quedó negado', 'Ya puedes cerrar.', 'bien'); });
      };
      if (tg && tg.showConfirm && tg.isVersionAtLeast && tg.isVersionAtLeast('6.2')) tg.showConfirm('¿Negar esta autorización?', si);
      else si(window.confirm('¿Negar esta autorización?'));
    });
  }

  // ---------- Activar la huella ----------
  function activar() {
    $('quien').textContent = '';
    pedir({ op: 'veract', a: codigo }).then(function (p) {
      if (!p || !p.ok) { terminar(error(p && p.error), 'Pide otro en SIGEF (Telegram de autorizaciones › Activar huella).', 'mal'); return; }
      $('negocio').textContent = p.negocio || '';
      titulo('Activar la huella de ' + (p.para || ''));
      if (!init) { terminar('Abre esto desde Telegram', 'Toca el botón «Activar mi huella» del mensaje, en tu teléfono.', 'mal'); return; }
      iniciarHuella(function (hay) {
        if (!hay) {
          terminar('Este teléfono no tiene huella para Telegram',
            'Revisa que el teléfono tenga la huella (o la cara) puesta y Telegram al día. Mientras tanto, apruebas con tu PIN.', 'mal');
          return;
        }
        $('quien').textContent = 'Toca el botón y pon tu huella. Así, las autorizaciones se aprueban con tu huella en este teléfono.';
        ver('zact', true);
      });
    }).catch(function () { terminar('No se pudo abrir', 'Revisa el internet y abre el botón otra vez.', 'mal'); });

    $('activar').addEventListener('click', function () {
      if (listo) return;
      var seguir = function () {
        bm.authenticate({ reason: 'Activar la huella para SIGEF BAWIL' }, function (ok) {
          if (!ok) { aviso('La huella no pasó. Prueba otra vez.', 'mal'); return; }
          var bio = hex(32);
          bm.updateBiometricToken(bio, function (guardado) {
            if (!guardado) { aviso('El teléfono no guardó la huella. Prueba otra vez.', 'mal'); return; }
            $('activar').disabled = true;
            aviso('Enviando…');
            pedir({ op: 'activar', a: codigo, init: init, bio: bio }).then(function (r) {
              if (r && r.ok) terminar('Listo: mandado', 'La caja lo revisa: en SIGEF sale si quedó activada. Ya puedes cerrar.', 'bien');
              else terminar(error(r && r.error), 'Pide otro en SIGEF.', 'mal');
            }).catch(function () { $('activar').disabled = false; aviso(error(''), 'mal'); });
          });
        });
      };
      try {
        if (bm.isAccessGranted) { seguir(); return; }
        if (bm.isAccessRequested) {
          aviso('Le dijiste a Telegram que no use la huella. Ábrelo en la configuración y permite la huella para este bot.', 'mal');
          try { bm.openSettings(); } catch (x) {}
          return;
        }
        bm.requestAccess({ reason: 'Para aprobar las autorizaciones de SIGEF BAWIL con tu huella' }, function (si) {
          if (si) seguir(); else aviso('Sin permiso para la huella no se puede activar.', 'mal');
        });
      } catch (x) { aviso('La huella no anda en este teléfono.', 'mal'); }
    });
  }

  if (token) aprobar(); else activar();
})();

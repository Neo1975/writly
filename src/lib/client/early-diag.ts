/**
 * Script messo in testa a ogni pagina (con il nonce della CSP): parte prima di qualunque altro codice
 * e scrive nel registro di diagnostica (stesso formato di `diag.ts`) se il documento si apre, se si
 * carica, e quali file di script o stile non arrivano. Serve a capire dove si ferma una pagina che
 * senza rete non parte nemmeno (e quindi non potrebbe registrare nulla da sé).
 */
export const EARLY_DIAG_SCRIPT = `(function(){try{
var K="writly:diag";
function L(m){try{var a=JSON.parse(localStorage.getItem(K)||"[]");a.push(new Date().toLocaleTimeString("it-IT")+" "+m);localStorage.setItem(K,JSON.stringify(a.slice(-80)))}catch(e){}}
L("documento aperto "+location.pathname);
addEventListener("error",function(e){var t=e.target;if(t&&t!==window&&(t.src||t.href)){L("FILE NON CARICATO: "+(t.src||t.href).replace(location.origin,""))}},true);
document.addEventListener("DOMContentLoaded",function(){L("DOM pronto "+location.pathname)});
addEventListener("load",function(){L("pagina caricata "+location.pathname)});
}catch(e){}})();`;

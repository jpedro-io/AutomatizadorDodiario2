(function () {
  if (document.getElementById('sigp-diario-automator-script')) return;

  const head = document.head || document.documentElement;

  const link = document.createElement('link');
  link.id = 'sigp-diario-automator-style';
  link.rel = 'stylesheet';
  link.href = chrome.runtime.getURL('sigp_automator.css');
  head.appendChild(link);

  const dataScript = document.createElement('script');
  dataScript.id = 'sigp-diario-data-script';
  dataScript.src = chrome.runtime.getURL('dados_diario.js');
  dataScript.async = false;

  dataScript.onload = function () {
    const appScript = document.createElement('script');
    appScript.id = 'sigp-diario-automator-script';
    appScript.src = chrome.runtime.getURL('sigp_automator.js');
    appScript.async = false;
    head.appendChild(appScript);
  };

  head.appendChild(dataScript);
})();

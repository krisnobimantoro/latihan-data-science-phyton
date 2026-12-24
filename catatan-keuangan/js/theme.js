// Dimuat paling awal supaya tema tidak berkedip saat halaman dibuka.
(function () {
  var tema = null;
  try { tema = localStorage.getItem('tema'); } catch (e) { /* penyimpanan diblokir */ }
  if (tema === 'light' || tema === 'dark') document.documentElement.dataset.theme = tema;
})();

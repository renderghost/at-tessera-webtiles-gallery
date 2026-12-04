// Sets data-theme before first paint so the page never flashes the wrong theme.
(function () {
	var pref = null;
	try {
		pref = localStorage.getItem('tessera:theme');
	} catch (e) {}
	var dark =
		pref === 'dark' ||
		(pref !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
	var root = document.documentElement;
	root.dataset.theme = dark ? 'dark' : 'light';
	root.style.colorScheme = dark ? 'dark' : 'light';
})();

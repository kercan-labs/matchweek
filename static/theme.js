// Applies the theme chosen with the button in the header before the page is painted.
// Kept in this browser only; without a choice the device's own setting is followed.
(function () {
	try {
		var theme = localStorage.getItem('mw_theme');
		if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
	} catch (e) {
		// Storage switched off: follow the device.
	}
})();

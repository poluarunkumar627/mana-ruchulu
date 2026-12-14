// Theme Toggle Functionality
const themeBtn = document.getElementById('themeBtn');
const body = document.body;

function setTheme(theme) {
    const dark = theme === 'dark';
    body.classList.toggle('dark-mode', dark);
    if (themeBtn) {
        themeBtn.textContent = dark ? '☀️' : '🌙';
        themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    }
    localStorage.setItem('theme', theme);
}

const savedTheme = localStorage.getItem('theme');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
setTheme(savedTheme || systemTheme);

if (themeBtn) {
    themeBtn.addEventListener('click', () => {
        setTheme(body.classList.contains('dark-mode') ? 'light' : 'dark');
    });
}
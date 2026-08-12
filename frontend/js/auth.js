document.addEventListener('DOMContentLoaded', () => {
    const loginTab = document.getElementById('loginTab');
    const registerTab = document.getElementById('registerTab');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');

    if (loginTab && registerTab) {
        loginTab.addEventListener('click', () => {
            loginTab.classList.add('active');
            registerTab.classList.remove('active');
            loginForm.classList.remove('hidden');
            registerForm.classList.add('hidden');
        });

        registerTab.addEventListener('click', () => {
            registerTab.classList.add('active');
            loginTab.classList.remove('active');
            registerForm.classList.remove('hidden');
            loginForm.classList.add('hidden');
        });
    }

    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('loginEmail').value.trim().toLowerCase();
            const password = document.getElementById('loginPassword').value;

            if (!email || !password) {
                if (typeof showToast === 'function') showToast('Please enter your email and password', 'error');
                return;
            }

            try {
                const data = await ApiService.login(email, password);
                handleAuthSuccess(data);
            } catch (error) {
                // error handled in ApiService
            }
        });
    }

    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('regEmail').value.trim().toLowerCase();
            const password = document.getElementById('regPassword').value;
            const name = document.getElementById('regName').value.trim();

            if (!name || !email || !password) {
                if (typeof showToast === 'function') showToast('Please fill in all required fields', 'error');
                return;
            }

            if (password.length < 6) {
                if (typeof showToast === 'function') showToast('Password must be at least 6 characters long', 'error');
                return;
            }

            const userData = {
                name,
                email,
                password,
                age: document.getElementById('regAge').value || null,
                weight: document.getElementById('regWeight').value || null,
                height: document.getElementById('regHeight').value || null,
            };

            try {
                const data = await ApiService.register(userData);
                handleAuthSuccess(data);
            } catch (error) {
                // error handled in ApiService
            }
        });
    }

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            window.location.reload();
        });
    }
});

function handleAuthSuccess(data) {
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify({ id: data.id, name: data.name, email: data.email, role: data.role || 'user' }));
    if (typeof showToast === 'function') showToast('🎉 Account authorized successfully!', 'success');
    if (typeof checkAuth === 'function') checkAuth();
}

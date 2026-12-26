(() => {
  const form = document.getElementById('login-form');
  const userInput = document.getElementById('username');
  const passInput = document.getElementById('password');
  const toggleBtn = document.getElementById('toggle-pw');
  const submitBtn = document.getElementById('submit-btn');
  const errorBox = document.getElementById('error-box');

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove('show');
    // Force reflow so shake animation replays on repeated errors
    void errorBox.offsetWidth;
    errorBox.classList.add('show');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.remove('show');
  }

  toggleBtn?.addEventListener('click', () => {
    const isPw = passInput.type === 'password';
    passInput.type = isPw ? 'text' : 'password';
    toggleBtn.setAttribute('aria-label', isPw ? '隐藏密码' : '显示密码');
    passInput.focus();
  });

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError();
    const username = userInput.value.trim();
    const password = passInput.value;
    if (!username || !password) {
      showError('请填写账号和密钥');
      (!username ? userInput : passInput).focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '启扉中…';
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username, password }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        showError(data.error || '登录失败，请稍后重试');
        passInput.select();
        return;
      }
      window.location.replace('/');
    } catch {
      showError('网络连接异常，请检查后重试');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '启扉入座';
    }
  });

  userInput?.focus();
})();

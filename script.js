(function () {
  const defaultAvatar =
    'data:image/svg+xml;base64,' +
    btoa(
      '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="#e5e7eb"/><circle cx="64" cy="50" r="24" fill="#9ca3af"/><rect x="30" y="84" width="68" height="32" rx="16" fill="#9ca3af"/></svg>'
    );

  const path = window.location.pathname;

  if (path.endsWith('/index.html') || path === '/' || path === '') {
    initLoginPage();
    return;
  }

  if (path.endsWith('/chat.html')) {
    initChatPage();
  }

  function initLoginPage() {
    const form = document.getElementById('loginForm');
    const errorEl = document.getElementById('loginError');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorEl.textContent = '';

      const formData = new FormData(form);
      const userId = String(formData.get('userId') || '').trim();
      const password = String(formData.get('password') || '').trim();

      try {
        const response = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, password })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          errorEl.textContent = 'Invalid Login';
          return;
        }

        localStorage.setItem('chatToken', data.token);
        localStorage.setItem('chatUserId', data.userId);
        if (data.profilePicture) {
          localStorage.setItem(`profile_${data.userId}`, data.profilePicture);
        }
        window.location.href = '/chat.html';
      } catch (error) {
        errorEl.textContent = 'Unable to login right now.';
      }
    });
  }

  async function initChatPage() {
    const token = localStorage.getItem('chatToken');
    const currentUser = localStorage.getItem('chatUserId');

    if (!token || !currentUser) {
      redirectToLogin();
      return;
    }

    const profileImage = document.getElementById('profileImage');
    const profileName = document.getElementById('profileName');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');
    const messagesEl = document.getElementById('chatMessages');
    const messageForm = document.getElementById('messageForm');
    const messageInput = document.getElementById('messageInput');
    const profileUpload = document.getElementById('profileUpload');
    const logoutBtn = document.getElementById('logoutBtn');

    profileName.textContent = currentUser;

    const localImage = localStorage.getItem(`profile_${currentUser}`);
    profileImage.src = localImage || defaultAvatar;

    try {
      const meResponse = await fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!meResponse.ok) {
        redirectToLogin();
        return;
      }

      const meData = await meResponse.json();
      setPresence(Boolean(meData.otherOnline));

      if (meData.profilePicture) {
        profileImage.src = meData.profilePicture;
        localStorage.setItem(`profile_${currentUser}`, meData.profilePicture);
      }
    } catch (error) {
      redirectToLogin();
      return;
    }

    const socket = io();

    socket.on('connect', () => {
      socket.emit('join', { token });
    });

    socket.on('joined', (payload) => {
      if (payload.profilePicture) {
        profileImage.src = payload.profilePicture;
      }

      setPresence(Boolean(payload.otherOnline));
      messagesEl.innerHTML = '';
      (payload.messages || []).forEach((msg) => renderMessage(msg, currentUser, messagesEl));
      scrollToBottom(messagesEl);
    });

    socket.on('message', (message) => {
      renderMessage(message, currentUser, messagesEl);
      scrollToBottom(messagesEl);
    });

    socket.on('presence', (payload) => {
      // Presence event comes from the other user; update current view accordingly.
      if (payload.userId !== currentUser) {
        setPresence(Boolean(payload.online));
      }
    });

    socket.on('profileUpdated', (payload) => {
      if (payload.userId === currentUser) {
        profileImage.src = payload.imageData || defaultAvatar;
        localStorage.setItem(`profile_${currentUser}`, payload.imageData || '');
      }
    });

    socket.on('joinError', (payload) => {
      alert(payload.message || 'Unable to join chat');
      redirectToLogin();
    });

    socket.on('forceLogout', (payload) => {
      alert(payload.message || 'Session ended');
      redirectToLogin();
    });

    profileUpload.addEventListener('change', () => {
      const file = profileUpload.files && profileUpload.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (!dataUrl.startsWith('data:image/')) return;

        profileImage.src = dataUrl;
        localStorage.setItem(`profile_${currentUser}`, dataUrl);
        socket.emit('profilePicture', {
          token,
          imageData: dataUrl
        });
      };
      reader.readAsDataURL(file);
    });

    messageForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = messageInput.value.trim();
      if (!text) return;

      socket.emit('message', { token, text });
      messageInput.value = '';
      messageInput.focus();
    });

    logoutBtn.addEventListener('click', () => {
      socket.disconnect();
      redirectToLogin();
    });

    window.addEventListener('beforeunload', () => {
      socket.disconnect();
    });
  }

  function setPresence(isOnline) {
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');

    statusText.textContent = isOnline ? 'Online' : 'Offline';
    statusDot.classList.toggle('online', isOnline);
    statusDot.classList.toggle('offline', !isOnline);
  }

  function renderMessage(message, currentUser, container) {
    const row = document.createElement('div');
    const isSent = message.sender === currentUser;

    row.className = `msg-row ${isSent ? 'sent' : 'received'}`;

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';

    const text = document.createElement('div');
    text.textContent = message.text;

    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    meta.textContent = formatTime(message.timestamp);

    bubble.appendChild(text);
    bubble.appendChild(meta);
    row.appendChild(bubble);
    container.appendChild(row);
  }

  function formatTime(ts) {
    const date = new Date(ts || Date.now());
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function scrollToBottom(container) {
    container.scrollTop = container.scrollHeight;
  }

  function redirectToLogin() {
    localStorage.removeItem('chatToken');
    localStorage.removeItem('chatUserId');
    window.location.href = '/index.html';
  }
})();

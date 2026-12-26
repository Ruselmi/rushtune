
    // Immediate Spotify OAuth Popup Redirect & Token Capturer
    (function checkSpotifyOAuthCallback() {
      if (window.location.hash && window.location.hash.includes('access_token=')) {
        try {
          const hash = window.location.hash.substring(1);
          const params = new URLSearchParams(hash);
          const token = params.get('access_token');
          if (token) {
            if (window.opener) {
              window.opener.postMessage({ type: 'SPOTIFY_AUTH_SUCCESS', token: token }, '*');
              window.close(); // Popup window auto hides / closes immediately!
            } else {
              localStorage.setItem('temp_spotify_token', token);
              window.history.replaceState(null, null, window.location.pathname);
            }
          }
        } catch (e) {
          console.error('[Spotify Auth Callback]', e);
        }
      }
    })();
  
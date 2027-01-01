// Pure Web Audio API alert synthesizer (works reliably across Chrome, Edge, Safari)
export function playAlertTone(kind: 'task-10m' | 'task-complete' | 'hour-23'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      kind === 'hour-23'
        ? [523.25, 659.25, 783.99, 1046.5] // C5 -> E5 -> G5 -> C6 warm golden chime
        : kind === 'task-complete'
          ? [659.25, 783.99, 987.77] // E5 -> G5 -> B5 crisp completion bell
          : [587.33, 880.0, 587.33]; // D5 -> A5 -> D5 10-minute focus reminder

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = kind === 'hour-23' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.38);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.4);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Ignore autoplay / AudioContext restrictions silently
  }
}

export function triggerDesktopBrowserNotification(title: string, body: string): void {
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/images/logo.png' });
    } else if (Notification.permission === 'default') {
      void Notification.requestPermission().then((perm) => {
        if (perm === 'granted') {
          new Notification(title, { body, icon: '/images/logo.png' });
        }
      });
    }
  } catch {
    // Ignore notification restrictions
  }
}

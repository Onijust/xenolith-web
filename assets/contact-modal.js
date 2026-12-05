(() => {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dialog = document.getElementById('contact-dialog');
  const contactButton = document.querySelector('[data-contact]');
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  // CONTACT button -> red fill -> modal grows from the button.
  // v5.18 adds an edit -> confirm -> send flow while delivery remains preview-only.
  const CONTACT_CONFIG = Object.freeze({
    endpoint: '/api/contact',
    deliveryEnabled: true,
    turnstileSitekey: '0x4AAAAAAFcZhSgkxJrymrO-'
  });
  const contactForm = document.getElementById('contact-form');
  const subjectField = document.querySelector('.contact-subject-field');
  const subjectTrigger = document.getElementById('contact-subject-trigger');
  const subjectInput = document.getElementById('contact-subject');
  const subjectValue = document.querySelector('[data-subject-value]');
  const subjectOptions = [...document.querySelectorAll('[data-subject-option]')];
  const emailInput = document.getElementById('contact-email');
  const messageInput = document.getElementById('contact-message');
  const messageCount = document.querySelector('[data-contact-count]');
  const contactStatus = document.querySelector('[data-contact-status]');
  const editStep = document.querySelector('[data-contact-step="edit"]');
  const confirmStep = document.querySelector('[data-contact-step="confirm"]');
  const confirmSubject = document.querySelector('[data-confirm-subject]');
  const confirmEmail = document.querySelector('[data-confirm-email]');
  const confirmMessage = document.querySelector('[data-confirm-message]');
  const confirmStatus = document.querySelector('[data-confirm-status]');
  const contactReview = document.querySelector('.contact-review');
  const contactBack = document.querySelector('.contact-back');
  const contactSend = document.querySelector('.contact-send');
  const dialogClose = document.querySelector('.dialog-close');
  const turnstileContainer = document.getElementById('contact-turnstile');
  const turnstileShell = document.querySelector('[data-turnstile-shell]');
  let subjectSelectionBusy = false;
  let turnstileWidgetId = null;
  let turnstileToken = '';
  let turnstilePendingResolve = null;
  let turnstilePendingReject = null;
  let turnstilePendingTimer = 0;

  const wait = (ms) => new Promise(resolve => window.setTimeout(resolve, ms));

  const settleTurnstilePending = (error = null, token = '') => {
    if (turnstilePendingTimer) {
      window.clearTimeout(turnstilePendingTimer);
      turnstilePendingTimer = 0;
    }
    const resolve = turnstilePendingResolve;
    const reject = turnstilePendingReject;
    turnstilePendingResolve = null;
    turnstilePendingReject = null;
    if (error) reject?.(error);
    else resolve?.(token);
  };

  const waitForTurnstileApi = async () => {
    for (let i = 0; i < 80; i += 1) {
      if (window.turnstile?.render) return window.turnstile;
      await wait(100);
    }
    throw new Error('Turnstile API did not load.');
  };

  // v5.27: keep Managed verification, but hide the Turnstile panel during
  // ordinary passive checks. Cloudflare may still show an interactive challenge
  // when it decides visitor interaction is actually required.
  const ensureTurnstileWidget = async () => {
    if (turnstileWidgetId !== null) return turnstileWidgetId;
    if (!turnstileContainer) throw new Error('Turnstile container is missing.');
    const api = await waitForTurnstileApi();
    turnstileWidgetId = api.render(turnstileContainer, {
      sitekey: CONTACT_CONFIG.turnstileSitekey,
      theme: 'light',
      appearance: 'interaction-only',
      callback: (token) => {
        turnstileToken = token || '';
        settleTurnstilePending(null, turnstileToken);
      },
      'expired-callback': () => {
        turnstileToken = '';
      },
      'timeout-callback': () => {
        turnstileToken = '';
        settleTurnstilePending(new Error('Turnstile challenge timed out.'));
      },
      'error-callback': (code) => {
        turnstileToken = '';
        console.warn('[Xenolith Turnstile] error', code);
        settleTurnstilePending(new Error(`Turnstile verification failed: ${code || 'unknown'}`));
        return true;
      }
    });
    return turnstileWidgetId;
  };

  const resetTurnstile = () => {
    turnstileToken = '';
    if (turnstilePendingReject) {
      settleTurnstilePending(new Error('Turnstile verification was cancelled.'));
    }
    // Remove the widget instead of resetting it. A reset immediately starts a
    // new verification cycle and can flash the Cloudflare panel just before the
    // modal closes. A fresh widget is created the next time it is needed.
    if (turnstileWidgetId !== null && window.turnstile?.remove) {
      try { window.turnstile.remove(turnstileWidgetId); } catch (_) {}
    } else if (turnstileContainer) {
      turnstileContainer.replaceChildren();
    }
    turnstileWidgetId = null;
  };

  const requestTurnstileToken = async () => {
    if (turnstileToken) return turnstileToken;
    await ensureTurnstileWidget();
    if (turnstileToken) return turnstileToken;
    if (turnstilePendingResolve) throw new Error('Turnstile verification is already running.');

    // Do not reset the widget here. The Managed check starts at render time,
    // exactly as on the successful standalone test page. If the visitor presses
    // Send before verification finishes, simply wait for the success callback.
    return new Promise((resolve, reject) => {
      turnstilePendingResolve = resolve;
      turnstilePendingReject = reject;
      turnstilePendingTimer = window.setTimeout(() => {
        turnstileToken = '';
        settleTurnstilePending(new Error('Turnstile verification timed out.'));
      }, 30000);
    });
  };

  const snapshotRect = (rect) => ({
    left: rect.left, top: rect.top, width: rect.width, height: rect.height
  });

  let pendingContactOriginRect = null;

  const setDialogOriginFromButton = (buttonRect = null) => {
    if (!dialog || !contactButton) return;
    const b = buttonRect || contactButton.getBoundingClientRect();

    // v5.31: always measure the dialog in its neutral, full-size position.
    // The previous implementation measured getBoundingClientRect() while the
    // dialog was still using the last open/close transform variables, so a
    // manually scrolled CONTACT button could inherit a stale origin.
    // During opening the dialog is invisible (.is-preparing), so temporarily
    // neutralizing these variables cannot flash on screen. While closing,
    // .is-open already forces translate(0) scale(1), so this is safe there too.
    dialog.style.setProperty('--dialog-from-x', '0px');
    dialog.style.setProperty('--dialog-from-y', '0px');
    dialog.style.setProperty('--dialog-from-scale-x', '1');
    dialog.style.setProperty('--dialog-from-scale-y', '1');
    const d = dialog.getBoundingClientRect();

    const dx = (b.left + b.width / 2) - (d.left + d.width / 2);
    const dy = (b.top + b.height / 2) - (d.top + d.height / 2);
    const sx = clamp(b.width / Math.max(d.width, 1), 0.10, 0.92);
    const sy = clamp(b.height / Math.max(d.height, 1), 0.08, 0.72);
    dialog.style.setProperty('--dialog-from-x', `${dx.toFixed(1)}px`);
    dialog.style.setProperty('--dialog-from-y', `${dy.toFixed(1)}px`);
    dialog.style.setProperty('--dialog-from-scale-x', sx.toFixed(3));
    dialog.style.setProperty('--dialog-from-scale-y', sy.toFixed(3));
  };

  const setSubjectMenu = (open) => {
    if (!subjectField || !subjectTrigger) return;
    subjectField.classList.toggle('is-open', open);
    subjectTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  const setContactStep = (step) => {
    const confirm = step === 'confirm';
    editStep?.classList.toggle('is-active', !confirm);
    confirmStep?.classList.toggle('is-active', confirm);
    editStep?.setAttribute('aria-hidden', confirm ? 'true' : 'false');
    confirmStep?.setAttribute('aria-hidden', confirm ? 'false' : 'true');
    if (editStep) editStep.toggleAttribute('inert', confirm);
    if (confirmStep) confirmStep.toggleAttribute('inert', !confirm);
  };

  const populateConfirmation = (payload) => {
    if (confirmSubject) confirmSubject.textContent = payload.subject;
    if (confirmEmail) confirmEmail.textContent = payload.email;
    if (confirmMessage) confirmMessage.textContent = payload.message;
    if (confirmStatus) confirmStatus.textContent = 'この内容で送信します、よろしいですか。';
    confirmStep?.classList.remove('is-result');
  };

  subjectTrigger?.addEventListener('click', () => {
    setSubjectMenu(!subjectField?.classList.contains('is-open'));
  });

  subjectOptions.forEach((option) => {
    option.addEventListener('click', async () => {
      if (subjectSelectionBusy) return;
      subjectSelectionBusy = true;
      subjectOptions.forEach(item => item.classList.remove('is-selecting'));
      option.classList.add('is-selecting');
      if (!prefersReduced) await wait(240);

      const value = option.dataset.subjectOption || option.textContent.trim();
      if (subjectInput) subjectInput.value = value;
      if (subjectValue) subjectValue.textContent = value;
      subjectOptions.forEach(item => item.setAttribute('aria-selected', item === option ? 'true' : 'false'));
      if (contactStatus) contactStatus.textContent = '';
      setSubjectMenu(false);

      if (!prefersReduced) await wait(120);
      option.classList.remove('is-selecting');
      subjectSelectionBusy = false;
    });
  });

  document.addEventListener('pointerdown', (event) => {
    if (!subjectField?.classList.contains('is-open')) return;
    if (!subjectField.contains(event.target)) setSubjectMenu(false);
  });

  const CONTACT_EMAIL_MAX = 254;
  const CONTACT_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
  const normalizeContactEmail = (value) => String(value || '').trim();
  const isContactEmailValid = (value) => {
    const email = normalizeContactEmail(value);
    return email.length > 0 && email.length <= CONTACT_EMAIL_MAX && CONTACT_EMAIL_PATTERN.test(email);
  };

  emailInput?.addEventListener('input', () => {
    if (contactStatus) contactStatus.textContent = '';
  });
  emailInput?.addEventListener('blur', () => {
    if (emailInput) emailInput.value = normalizeContactEmail(emailInput.value).slice(0, CONTACT_EMAIL_MAX);
  });

  const CONTACT_MESSAGE_MAX = 2048;
  let messageIsComposing = false;

  const enforceMessageLimit = () => {
    if (!messageInput) return;
    if (messageInput.value.length > CONTACT_MESSAGE_MAX) {
      messageInput.value = messageInput.value.slice(0, CONTACT_MESSAGE_MAX);
      const caret = messageInput.value.length;
      try { messageInput.setSelectionRange(caret, caret); } catch (_) {}
    }
    if (messageCount) messageCount.textContent = String(messageInput.value.length);
  };

  messageInput?.addEventListener('compositionstart', () => {
    messageIsComposing = true;
  });

  messageInput?.addEventListener('compositionend', () => {
    messageIsComposing = false;
    enforceMessageLimit();
    // Some IMEs commit the final text immediately after compositionend.
    // Re-check on the next task so the 2048-character cap is never bypassed.
    window.setTimeout(enforceMessageLimit, 0);
  });

  messageInput?.addEventListener('input', (event) => {
    if (!messageIsComposing && !event.isComposing) enforceMessageLimit();
    else if (messageCount) messageCount.textContent = String(Math.min(messageInput.value.length, CONTACT_MESSAGE_MAX));
    if (contactStatus) contactStatus.textContent = '';
  });

  messageInput?.addEventListener('blur', enforceMessageLimit);

  const resetContactFlow = () => {
    contactForm?.reset();
    if (subjectInput) subjectInput.value = '';
    if (subjectValue) subjectValue.textContent = 'お問い合わせ内容';
    subjectOptions.forEach(item => { item.setAttribute('aria-selected', 'false'); item.classList.remove('is-selecting'); });
    subjectSelectionBusy = false;
    if (messageCount) messageCount.textContent = '0';
    if (contactStatus) contactStatus.textContent = '';
    if (confirmSubject) confirmSubject.textContent = '';
    if (confirmEmail) confirmEmail.textContent = '';
    if (confirmMessage) confirmMessage.textContent = '';
    if (confirmStatus) confirmStatus.textContent = 'この内容で送信します、よろしいですか。';
    confirmStep?.classList.remove('is-result');
    contactReview?.classList.remove('is-activating', 'is-busy');
    contactSend?.classList.remove('is-activating', 'is-busy');
    contactBack?.classList.remove('is-activating', 'is-busy');
    setSubjectMenu(false);
    resetTurnstile();
    setContactStep('edit');
  };

  const openDialog = () => {
    if (!dialog || !contactButton || dialog.open || contactButton.classList.contains('is-activating')) return;

    // Capture the button at the exact click position. This matters when the
    // button is partly clipped by the viewport and also prevents a stale
    // origin from the previous open from being used for the first frame.
    const originRect = pendingContactOriginRect || snapshotRect(contactButton.getBoundingClientRect());
    pendingContactOriginRect = null;

    contactButton.classList.add('is-activating');
    const fillDelay = prefersReduced ? 0 : 360;
    window.setTimeout(() => {
      // showModal() makes the dialog measurable. Set the transform origin
      // synchronously BEFORE the browser gets a chance to paint it. In v5.29
      // this was deferred to requestAnimationFrame(), so the very first open
      // could paint from the default viewport-center origin.
      dialog.classList.remove('is-open', 'is-closing');
      dialog.classList.add('is-preparing');
      // iOS WebKit can misplace native carets in fixed top-layer dialogs
      // when the underlying document has a large scroll offset (bug 300952).
      // Opt in only on policy pages; preserve the homepage/desktop behavior.
      if (dialog.hasAttribute('data-policy-document-position') &&
          (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
           (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))) {
        const pageTop = window.visualViewport?.pageTop ?? window.scrollY;
        dialog.style.setProperty('--policy-dialog-document-top', `${Math.max(0, pageTop) + 14}px`);
        dialog.classList.add('policy-document-position');
      }
      dialog.showModal();
      setDialogOriginFromButton(originRect);
      void dialog.offsetWidth; // commit the correct closed transform as frame 0
      dialog.classList.remove('is-preparing');
      dialog.focus({ preventScroll: true });

      contactButton.classList.remove('is-activating');
      contactButton.classList.add('is-modal-open');

      requestAnimationFrame(() => {
        // A second frame guarantees the transition always starts from the
        // captured button, including the first open on PC/iOS.
        requestAnimationFrame(() => dialog.classList.add('is-open'));
      });
    }, fillDelay);
  };

  let closingDialog = false;
  const closeDialog = ({ afterClose = null } = {}) => {
    if (!dialog?.open || closingDialog) return;
    closingDialog = true;
    setSubjectMenu(false);
    setDialogOriginFromButton();
    dialog.classList.remove('is-open');
    dialog.classList.add('is-closing');

    const finish = () => {
      dialog.classList.remove('is-closing');
      dialog.close();
      dialog.classList.remove('policy-document-position');
      dialog.style.removeProperty('--policy-dialog-document-top');
      contactReview?.classList.remove('is-activating', 'is-busy');
      contactSend?.classList.remove('is-activating', 'is-busy');
    contactBack?.classList.remove('is-activating', 'is-busy');
      contactButton?.classList.remove('is-modal-open', 'is-activating');
      closingDialog = false;
      if (typeof afterClose === 'function') afterClose();
    };
    if (prefersReduced) finish();
    else window.setTimeout(finish, 540);
  };

  const buildContactPayload = () => ({
    subject: subjectInput?.value.trim() || '',
    email: normalizeContactEmail(emailInput?.value).slice(0, CONTACT_EMAIL_MAX),
    message: messageInput?.value.slice(0, CONTACT_MESSAGE_MAX) || '',
    page: window.location.href,
    sentAt: new Date().toISOString()
  });

  const deliverContact = async (payload, verificationToken) => {
    if (!CONTACT_CONFIG.deliveryEnabled) return { ok: true, preview: true };
    if (!verificationToken) throw new Error('Turnstile token is missing.');

    const response = await fetch(CONTACT_CONFIG.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        ...payload,
        turnstileToken: verificationToken
      })
    });

    const data = await response.json().catch(() => ({}));
    // The token is single-use. Do not reset the widget here: resetting would
    // immediately launch another verification and briefly show the Cloudflare
    // panel while the result message is on screen. Cleanup happens after close.
    turnstileToken = '';
    if (!response.ok || data.ok !== true) {
      throw new Error(data.error || `Contact delivery failed: ${response.status}`);
    }
    return data;
  };

  contactForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!contactReview || contactReview.classList.contains('is-busy')) return;

    const payload = buildContactPayload();
    if (!payload.subject) {
      if (contactStatus) contactStatus.textContent = 'お問い合わせ内容を選択してください。';
      setSubjectMenu(true);
      subjectTrigger?.focus({ preventScroll: true });
      return;
    }
    if (!payload.email) {
      if (contactStatus) contactStatus.textContent = 'メールアドレスをご入力ください。';
      emailInput?.focus({ preventScroll: true });
      return;
    }
    if (!isContactEmailValid(payload.email)) {
      if (contactStatus) contactStatus.textContent = 'メールアドレスを再度お確かめください。';
      emailInput?.focus({ preventScroll: true });
      return;
    }
    if (!payload.message.trim()) {
      if (contactStatus) contactStatus.textContent = 'メッセージをご入力ください。';
      messageInput?.focus({ preventScroll: true });
      return;
    }

    contactReview.classList.add('is-activating', 'is-busy');
    if (contactStatus) contactStatus.textContent = '';
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (!prefersReduced) await wait(420);
    populateConfirmation(payload);
    contactReview.classList.remove('is-activating', 'is-busy');
    setContactStep('confirm');
    requestAnimationFrame(() => {
      ensureTurnstileWidget().catch((error) => console.warn('[Xenolith Turnstile]', error));
    });
  });

  contactBack?.addEventListener('click', async () => {
    if (!contactBack || contactBack.classList.contains('is-busy') || contactSend?.classList.contains('is-busy')) return;
    contactBack.classList.add('is-activating', 'is-busy');
    if (!prefersReduced) await wait(420);
    if (confirmStatus) confirmStatus.textContent = 'この内容で送信します、よろしいですか。';
    confirmStep?.classList.remove('is-result');
    setContactStep('edit');
    contactBack.classList.remove('is-activating', 'is-busy');
  });

  contactSend?.addEventListener('click', async () => {
    if (!contactSend || contactSend.classList.contains('is-busy')) return;
    const payload = buildContactPayload();
    contactSend.classList.add('is-activating', 'is-busy');
    contactBack?.setAttribute('disabled', '');
    confirmStep?.classList.add('is-result');

    const fill = prefersReduced ? Promise.resolve() : wait(420);
    try {
      if (confirmStatus) confirmStatus.textContent = 'セキュリティ確認中です。';
      const verificationToken = await requestTurnstileToken();
      const result = await deliverContact(payload, verificationToken);
      await fill;
      if (confirmStatus) {
        confirmStatus.textContent = '送信しました。';
      }
    } catch (error) {
      console.error(error);
      resetTurnstile();
      await fill;
      if (confirmStatus) confirmStatus.textContent = '通信トラブルにより送信できませんでした。お手数ですが、時間をおいて再度送信ください。';
    }

    await wait(prefersReduced ? 0 : 2000);
    contactBack?.removeAttribute('disabled');
    closeDialog({ afterClose: resetContactFlow });
  });


  // v5.31: capture the button rectangle at the actual click activation time,
  // not pointerdown. This is the exact visual position the user clicked, even
  // after manual scrolling, momentum scrolling, partial clipping, or keyboard
  // activation. The snapshot is then kept stable during the red-fill delay.
  contactButton?.addEventListener('click', (event) => {
    if (event.currentTarget instanceof HTMLAnchorElement) event.preventDefault();
    const button = event.currentTarget;
    if (button instanceof Element) {
      pendingContactOriginRect = snapshotRect(button.getBoundingClientRect());
    }
    openDialog();
  });
  dialogClose?.addEventListener('click', () => closeDialog({ afterClose: resetContactFlow }));
  dialog?.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (subjectField?.classList.contains('is-open')) setSubjectMenu(false);
    // Form data is intentionally discarded only through the visible X button.
  });
  dialog?.addEventListener('click', (event) => {
    // Backdrop clicks do not discard entered data; use the visible X button instead.
    if (event.target === dialog) return;
  });
  window.addEventListener('resize', () => {
    if (dialog?.open) setDialogOriginFromButton();
  }, { passive: true });


})();

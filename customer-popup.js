/* The Kisan Store customer enquiry popup. Configure APPS_SCRIPT_URL before launch.
   Text follows the site language (English or Hindi) and updates when the
   visitor switches language. Field names, the payload and the once-per-session
   rule are unchanged. */
(() => {
  'use strict';
  const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyv66Z94EiaxqKNQCfIgqQl9tKJNL3SGzcZajDMxkySWaLwJkjN05g-y4qrgot0m2u2/exec';
  const SESSION_KEY = 'kisan-store-enquiry-popup-seen';
  const DELAY_MS = 9000;
  const RETRY_MS = 4000;

  // Hindi wording matches the enquiry form on contact.html.
  const TEXT = {
    en: {
      close: 'Close form', brandTop: 'THE KISAN STORE', brandBottom: 'HARDWARE | SANITARY | PIPES',
      title: 'Need help finding the right product?',
      intro: 'Share what you’re looking for. Our store team can help with product availability and enquiries.',
      name: 'Your name *', namePh: 'Enter your name',
      phone: 'Mobile number *', phonePh: 'Enter your mobile number',
      locality: 'Village / locality *', localityPh: 'Your village or locality',
      product: 'Product you need *', productPh: 'e.g. PVC pipes, taps, paint, tools',
      consent: 'I agree that The Kisan Store may use these details to respond to this enquiry.', privacy: 'Privacy details',
      marketing: 'Yes, I’d also like to receive occasional offers and store updates by phone or WhatsApp. (Optional)',
      submit: 'Send my enquiry', sending: 'Sending…', sent: 'Enquiry sent', retry: 'Try again',
      footnote: 'Your details are used to handle your enquiry. Promotional updates are optional and can be declined.',
      notConnected: 'The enquiry form is not connected yet. Please call or WhatsApp the store for now.',
      thanks: 'Thank you! Your enquiry has been sent. We’ll get in touch if needed.',
      failed: 'We couldn’t send this right now. Please call or WhatsApp the store at +91 96675 40112.' // kisan:phone-display
    },
    hi: {
      close: 'फ़ॉर्म बंद करें', brandTop: 'द किसान स्टोर', brandBottom: 'हार्डवेयर | सैनिटरी | पाइप',
      title: 'सही सामान ढूँढने में मदद चाहिए?',
      intro: 'बताइए आपको क्या चाहिए। हमारी दुकान की टीम सामान की उपलब्धता और पूछताछ में मदद करेगी।',
      name: 'आपका नाम *', namePh: 'अपना नाम लिखें',
      phone: 'मोबाइल नंबर *', phonePh: 'अपना मोबाइल नंबर लिखें',
      locality: 'गाँव / इलाका *', localityPh: 'अपने गाँव या इलाके का नाम लिखें',
      product: 'ज़रूरी सामान *', productPh: 'जैसे पाइप, नल, पेंट, औज़ार',
      consent: 'मैं द किसान स्टोर को अपनी पूछताछ का जवाब देने के लिए इन जानकारियों का उपयोग करने की अनुमति देता/देती हूँ।', privacy: 'गोपनीयता की जानकारी',
      marketing: 'वैकल्पिक: मैं फ़ोन या व्हाट्सऐप पर कभी-कभी ऑफ़र और दुकान के अपडेट पाना चाहता/चाहती हूँ।',
      submit: 'पूछताछ भेजें', sending: 'भेजा जा रहा है…', sent: 'पूछताछ भेज दी गई', retry: 'फिर से कोशिश करें',
      footnote: 'आपकी जानकारी का उपयोग पूछताछ का जवाब देने के लिए किया जाएगा। प्रचार संदेश पाना वैकल्पिक है।',
      notConnected: 'पूछताछ फ़ॉर्म अभी जुड़ा नहीं है। कृपया अभी दुकान पर कॉल या व्हाट्सऐप करें।',
      thanks: 'धन्यवाद! आपकी पूछताछ भेज दी गई है। ज़रूरत होने पर हम आपसे संपर्क करेंगे।',
      failed: 'अभी पूछताछ नहीं भेजी जा सकी। कृपया +91 96675 40112 पर कॉल या व्हाट्सऐप करें।' // kisan:phone-display
    }
  };
  const t = () => TEXT[document.documentElement.lang === 'hi' ? 'hi' : 'en'];

  function addPopup() {
    if (document.getElementById('ks-customer-overlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'ks-customer-overlay'; overlay.hidden = true;
    overlay.innerHTML = `
      <section id="ks-customer-dialog" role="dialog" aria-modal="true" aria-labelledby="ks-popup-title" aria-describedby="ks-popup-description" tabindex="-1">
        <button class="ks-popup-close" type="button" data-t-label="close"><svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-close"></use></svg></button>
        <div class="ks-popup-head"><div class="ks-popup-brand"><span class="ks-popup-mark" aria-hidden="true">KH</span><span><strong data-t="brandTop"></strong><small data-t="brandBottom"></small></span></div>
          <h2 id="ks-popup-title" data-t="title"></h2><p class="ks-popup-intro" id="ks-popup-description" data-t="intro"></p></div>
        <div class="ks-popup-body"><p class="ks-form-status" id="ks-popup-status" role="status" aria-live="polite" hidden></p>
          <form id="ks-customer-form">
            <label class="ks-field"><span data-t="name"></span><input name="customerName" autocomplete="name" maxlength="100" required data-t-ph="namePh"></label>
            <label class="ks-field"><span data-t="phone"></span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required pattern="[+0-9\\(\\)\\s\\-]{8,20}" data-t-ph="phonePh"></label>
            <label class="ks-field"><span data-t="locality"></span><input name="locality" autocomplete="address-level2" maxlength="120" required data-t-ph="localityPh"></label>
            <label class="ks-field"><span data-t="product"></span><input name="product" maxlength="250" required data-t-ph="productPh"></label>
            <label class="ks-consent"><input type="checkbox" name="enquiryConsent" value="yes" required><span><span data-t="consent"></span> <a href="/privacy.html" target="_blank" rel="noopener" data-t="privacy"></a></span></label>
            <label class="ks-consent"><input type="checkbox" name="marketingConsent" value="yes"><span data-t="marketing"></span></label>
            <label class="ks-honeypot" aria-hidden="true">Leave this field empty<input name="website" tabindex="-1" autocomplete="off"></label>
            <button class="ks-submit" type="submit"><span class="ks-submit-label" data-t="submit"></span><svg class="icon icon-arrow" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-arrow-right"></use></svg></button><p class="ks-popup-footnote" data-t="footnote"></p>
          </form></div></section>`;
    document.body.appendChild(overlay);
    const dialog = overlay.querySelector('#ks-customer-dialog'), closeButton = overlay.querySelector('.ks-popup-close'), form = overlay.querySelector('#ks-customer-form'), status = overlay.querySelector('#ks-popup-status'), submitButton = form.querySelector('button[type="submit"]'), submitLabel = submitButton.querySelector('.ks-submit-label');
    let previousFocus = null;
    let statusKey = '';
    let submitKey = 'submit';

    // Fill every text from the current language; called again on language change.
    function applyText() {
      const words = t();
      overlay.querySelectorAll('[data-t]').forEach(el => { el.textContent = words[el.dataset.t]; });
      overlay.querySelectorAll('[data-t-ph]').forEach(el => { el.placeholder = words[el.dataset.tPh]; });
      overlay.querySelectorAll('[data-t-label]').forEach(el => { el.setAttribute('aria-label', words[el.dataset.tLabel]); });
      submitLabel.textContent = words[submitKey];
      if (statusKey) status.textContent = words[statusKey];
    }
    function showStatus(key, type) { statusKey = key; status.textContent = t()[key]; status.className = `ks-form-status ${type}`; status.hidden = false; }
    function setSubmit(key) { submitKey = key; submitLabel.textContent = t()[key]; }
    applyText();
    document.addEventListener('kisan:language-change', applyText);

    function closePopup() { overlay.hidden = true; document.body.style.overflow = ''; if (previousFocus && previousFocus.focus) previousFocus.focus(); }
    function openPopup() { if (!overlay.hidden) return; applyText(); previousFocus = document.activeElement; overlay.hidden = false; document.body.style.overflow = 'hidden'; dialog.focus({ preventScroll: true }); try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (_) {} }
    closeButton.addEventListener('click', closePopup);
    overlay.addEventListener('click', e => { if (e.target === overlay) closePopup(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !overlay.hidden) closePopup(); if (e.key === 'Tab' && !overlay.hidden) { const f = [...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),a[href]')].filter(x => x.offsetParent !== null); if (!f.length) return; if (document.activeElement === dialog) { e.preventDefault(); (e.shiftKey ? f[f.length-1] : f[0]).focus(); } else if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length-1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length-1]) { e.preventDefault(); f[0].focus(); } } });
    form.addEventListener('submit', async e => {
      e.preventDefault(); status.hidden = true; statusKey = '';
      if (form.elements.website.value) return;
      if (APPS_SCRIPT_URL.includes('PASTE_YOUR_GOOGLE')) { showStatus('notConnected', 'error'); return; }
      submitButton.disabled = true; setSubmit('sending');
      const values = new URLSearchParams();
      ['customerName','phone','locality','product'].forEach(k => values.set(k, form.elements[k].value.trim()));
      values.set('enquiryConsent', form.elements.enquiryConsent.checked ? 'yes' : 'no'); values.set('marketingConsent', form.elements.marketingConsent.checked ? 'yes' : 'no'); values.set('website',''); values.set('pageUrl', location.href);
      try {
        // Google Apps Script responses may not permit CORS. no-cors submits the URL-encoded request but cannot verify server success.
        await fetch(APPS_SCRIPT_URL, { method:'POST', mode:'no-cors', body:values });
        form.reset(); form.hidden = true; showStatus('thanks', 'success'); setSubmit('sent');
      } catch (_) { showStatus('failed', 'error'); submitButton.disabled = false; setSubmit('retry'); }
    });
    // Never interrupt a visitor who is typing, has started a review, or has the menu, search or a photo open.
    function visitorIsBusy() {
      const root = document.documentElement;
      if (document.hidden || root.classList.contains('nav-open') || root.classList.contains('ks-search-open') || document.body.classList.contains('media-lightbox-active')) return true;
      const active = document.activeElement;
      if (active && active !== document.body && (active.matches('input,textarea,select,iframe') || active.isContentEditable)) return true;
      return [...document.querySelectorAll('main form input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), main form textarea')].some(field => field.value.trim() !== '');
    }
    function openWhenFree() { if (visitorIsBusy()) window.setTimeout(openWhenFree, RETRY_MS); else openPopup(); }
    let seen = false; try { seen = sessionStorage.getItem(SESSION_KEY) === '1'; } catch (_) {}
    if (!seen) window.setTimeout(openWhenFree, DELAY_MS);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addPopup, { once:true }); else addPopup();
})();

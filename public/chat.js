const session = crypto.randomUUID();
const composer = el('composer');
const log = el('messages');
const scroller = el('chat-scroll');
const welcome = el('welcome');
let sending = false;

// Clear the browser key that older versions used to share sessions across tabs.
try { localStorage.removeItem('dulzorChat'); } catch {}

function clearConversation() {
  for (const audio of document.querySelectorAll('.chat audio')) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  log.replaceChildren();
  el('actions').replaceChildren();
  composer.reset();
}

window.addEventListener('pagehide', clearConversation);
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

function scrollToLatest() {
  scroller.scrollTop = scroller.scrollHeight;
}

function bubble(text, mine = false) {
  const message = node('div', text);
  message.className = mine ? 'bubble mine' : 'bubble';
  log.append(message);
  scrollToLatest();
  return message;
}

async function writeReply(text) {
  const message = bubble('');
  log.setAttribute('aria-busy', 'true');
  try {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const words = text.match(/\S+\s*/gu) || [];
      for (let i = 0; i < words.length; i += 2) {
        const follow = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48;
        message.append(words.slice(i, i + 2).join(''));
        if (follow) scrollToLatest();
        await new Promise(resolve => setTimeout(resolve, 28));
      }
    }
    const follow = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48;
    const lines = text.split('\n');
    const firstBullet = lines.findIndex(line => line.startsWith('• '));
    if (firstBullet >= 0 && lines.slice(firstBullet).every(line => line.startsWith('• '))) {
      const list = document.createElement('ul');
      for (const line of lines.slice(firstBullet)) list.append(node('li', line.slice(2)));
      message.replaceChildren(lines.slice(0, firstBullet).join('\n'), list);
    } else {
      message.textContent = text;
    }
    if (follow) scrollToLatest();
  } finally {
    log.setAttribute('aria-busy', 'false');
  }
}

function attachPreview(parent, src, celebration = false) {
  const img = document.createElement('img');
  img.className = celebration ? 'kitchen-scene' : 'chat-photo';
  img.alt = celebration ? 'Una pastelera lleva tu torta a la cocina.' : 'Foto de referencia de la torta';
  img.src = src;
  if (celebration) {
    img.width = 400;
    img.height = 112;
  }
  img.addEventListener('load', scrollToLatest, {once: true});
  parent.append(img);
}

function showReviewActions(done) {
  const button = node('button', done ? 'Nueva solicitud' : 'Enviar solicitud');
  button.onclick = () => {
    if (!done) {
      turn({confirm: true});
      return;
    }
    location.reload();
  };
  el('actions').append(button);
  if (done) return;

  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Corregir un dato');
  select.add(new Option('Corregir un dato', ''));
  for (const [key, label] of Object.entries(labels)) select.add(new Option(label, key));
  select.onchange = () => { if (select.value) turn({edit: select.value}); };
  el('actions').append(select);
}

function setSending(value) {
  sending = value;
  composer.querySelector('[type=submit]').disabled = value;
  el('photo').disabled = value;
  el('voice-start').disabled = value;
  el('switch-voice').disabled = value || composer.hidden;
}

async function turn(body = {}, voice) {
  if (sending) return false;
  setSending(true);
  const showWelcomeOnError = !welcome.hidden && !voice;
  welcome.hidden = true;
  el('status').textContent = voice ? 'Escuchando tu nota…' : 'Dulzor está escribiendo…';
  const outgoing = body.message || (body.photo ? 'Foto de referencia adjunta' : '');
  const sent = voice ? voiceBubble(voice, () => turn(body, voice)) : outgoing ? bubble(outgoing, true) : null;
  if (body.photo) attachPreview(sent, body.photo);
  if (body.message) el('message').value = '';

  try {
    const response = await post('chat', {...body, session});
    sent?.querySelector('.voice-retry')?.remove();
    if (response.photo) attachPreview(bubble('Foto de referencia adjunta', true), response.photo);
    el('actions').replaceChildren();

    if (response.done) {
      clearConversation();
      attachPreview(log, '/cocina.svg', true);
    } else if (response.ready || (!Object.keys(body).length && Object.keys(response.fields).length)) {
      bubble(summary(response.fields));
    }

    el('status').textContent = '';
    await writeReply(response.reply);
    composer.hidden = response.ready;
    if (response.ready) showReviewActions(response.done);
    scrollToLatest();
    return true;
  } catch (error) {
    if (voice) sent.querySelector('.voice-retry').hidden = false;
    else sent?.remove();
    if (showWelcomeOnError) welcome.hidden = false;
    if (body.message && !el('message').value) el('message').value = body.message;
    el('status').textContent = error.message;
    return false;
  } finally {
    setSending(false);
  }
}

composer.onsubmit = event => {
  event.preventDefault();
  const message = el('message').value.trim();
  if (message) turn({message});
};

el('photo').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || !file.size || file.size > 1700000) {
    el('status').textContent = 'Selecciona una imagen JPG, PNG o WebP de hasta 1,7 MB.';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => turn({photo: reader.result});
  reader.onerror = () => { el('status').textContent = 'No se pudo leer la imagen.'; };
  reader.readAsDataURL(file);
};

el('switch-chat').onclick = () => {
  if (composer.hidden) el('actions').querySelector('button')?.focus();
  else el('message').focus();
};

el('start-quote').onclick = () => {
  welcome.hidden = true;
  const guide = el('quote-guide').content.cloneNode(true);
  bubble('').append(...guide.children);
  scrollToLatest();
  el('message').focus();
};

el('start-photo').onclick = () => el('photo').click();
for (const suggestion of welcome.querySelectorAll('[data-message]')) {
  suggestion.onclick = () => turn({message: suggestion.dataset.message});
}

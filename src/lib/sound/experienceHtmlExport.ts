import type { Experience } from '../../data/seed';
import { isSafePublicAudioUrl } from '../sharing';

export interface StandaloneHtmlAudioBundle {
  bgAudioSrc?: string;
  bgAudioTitle?: string;
  bgAudioAttribution?: string;
  bgAudioVolume: number;
  bgAudioFade: boolean;
  bgAudioAutoplay: boolean;
  sfxAudioSrc?: string;
  sfxAudioTitle?: string;
  sfxAudioVolume: number;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char)
  );
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not serialize audio blob.'));
      reader.readAsDataURL(blob);
    });
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const mime = blob.type || 'audio/wav';
  return `data:${mime};base64,${btoa(binary)}`;
}

function isSafeEmbeddedAudioSrc(src?: string): src is string {
  if (!src || typeof src !== 'string') return false;
  return src.startsWith('data:audio/') || isSafePublicAudioUrl(src);
}

export function buildStandaloneExperienceHtml(
  item: Experience,
  typeLabelText: string,
  audio?: StandaloneHtmlAudioBundle
): string {
  const safePhoto =
    item.photo && (item.photo.startsWith('data:image/') || isSafePublicAudioUrl(item.photo))
      ? `<img class="photo" src="${escapeHtml(item.photo)}" alt="Saved keepsake photograph">`
      : '';

  const safeBgSrc = isSafeEmbeddedAudioSrc(audio?.bgAudioSrc) ? audio?.bgAudioSrc : undefined;
  const safeSfxSrc = isSafeEmbeddedAudioSrc(audio?.sfxAudioSrc) ? audio?.sfxAudioSrc : undefined;
  const hasBg = Boolean(safeBgSrc);
  const hasSfx = Boolean(safeSfxSrc);
  const bgVol = Math.max(0.1, Math.min(1, audio?.bgAudioVolume ?? 0.48));
  const sfxVol = Math.max(0.1, Math.min(1, audio?.sfxAudioVolume ?? 0.72));
  const bgFade = audio?.bgAudioFade !== false;
  const bgAutoplay = Boolean(audio?.bgAudioAutoplay);

  const audioBarHtml =
    hasBg || hasSfx
      ? `<section class="audio-bar" aria-label="Keepsake audio controls">
  ${
    hasBg
      ? `<div class="audio-row">
    <button type="button" id="bg-toggle" class="audio-btn primary">Play music</button>
    <span class="audio-label">${escapeHtml(audio?.bgAudioTitle || 'Background music')}</span>
    <label class="vol-wrap"><span>Vol</span><input id="bg-vol" type="range" min="10" max="100" value="${Math.round(bgVol * 100)}" aria-label="Background music volume"></label>
  </div>
  <audio id="bg-audio" loop preload="auto" src="${escapeHtml(safeBgSrc!)}"></audio>`
      : ''
  }
  ${
    hasSfx
      ? `<div class="audio-row">
    <button type="button" id="sfx-btn" class="audio-btn">Play sound effect: ${escapeHtml(audio?.sfxAudioTitle || 'Effect')}</button>
  </div>
  <audio id="sfx-audio" preload="auto" src="${escapeHtml(safeSfxSrc!)}"></audio>`
      : ''
  }
  ${
    audio?.bgAudioAttribution
      ? `<p class="audio-credit">${escapeHtml(audio.bgAudioAttribution)}</p>`
      : ''
  }
  <p id="audio-hint" class="audio-hint" hidden>Tap “Play music” to start the keepsake soundtrack.</p>
</section>`
      : '';

  const audioScriptHtml =
    hasBg || hasSfx
      ? `<script>(function(){
var bg=document.getElementById('bg-audio');
var bgBtn=document.getElementById('bg-toggle');
var volEl=document.getElementById('bg-vol');
var sfx=document.getElementById('sfx-audio');
var sfxBtn=document.getElementById('sfx-btn');
var hint=document.getElementById('audio-hint');
var useFade=${bgFade ? 'true' : 'false'};
var targetVol=${bgVol.toFixed(2)};
var rampTimer=null;
function ramp(el,from,to,ms,done){
  if(rampTimer){cancelAnimationFrame(rampTimer);rampTimer=null;}
  if(!useFade||ms<=16){el.volume=to;if(done)done();return;}
  var t0=performance.now();el.volume=from;
  function step(now){
    var p=Math.min(1,(now-t0)/ms);
    el.volume=Math.max(0,Math.min(1,from+(to-from)*p));
    if(p<1){rampTimer=requestAnimationFrame(step);}else{rampTimer=null;if(done)done();}
  }
  rampTimer=requestAnimationFrame(step);
}
if(bg&&bgBtn){
  bg.volume=targetVol;
  if(volEl){volEl.addEventListener('input',function(){targetVol=Math.max(0.1,Math.min(1,Number(volEl.value)/100));bg.volume=targetVol;});}
  bgBtn.addEventListener('click',function(){
    if(hint)hint.hidden=true;
    if(bg.paused){
      bg.volume=useFade?0.02:targetVol;
      bg.play().then(function(){
        bgBtn.textContent='Pause music';
        ramp(bg,bg.volume,targetVol,700);
      }).catch(function(){if(hint)hint.hidden=false;});
    }else{
      ramp(bg,bg.volume,0,420,function(){bg.pause();bg.volume=targetVol;bgBtn.textContent='Play music';});
    }
  });
  if(${bgAutoplay ? 'true' : 'false'}){
    bg.volume=useFade?0.02:targetVol;
    bg.play().then(function(){
      bgBtn.textContent='Pause music';
      ramp(bg,bg.volume,targetVol,800);
    }).catch(function(){if(hint)hint.hidden=false;});
  }
}
if(sfx&&sfxBtn){
  sfx.volume=${sfxVol.toFixed(2)};
  sfxBtn.addEventListener('click',function(){
    sfx.currentTime=0;
    sfx.play().catch(function(){});
  });
}
})();</script>`
      : '';

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(item.title)}</title><style>body{margin:0;background:#f6f2e9;color:#29352e;font-family:Georgia,serif;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box}.card{max-width:640px;width:100%;background:#fffdf8;padding:clamp(28px,7vw,64px);box-shadow:0 24px 80px #263d2918;border:1px solid #e6ddcb;border-radius:14px}.eyebrow{font:700 11px Arial,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#9a8057}.title{font-size:clamp(30px,6vw,52px);line-height:1.12;margin:20px 0}.photo{max-width:100%;max-height:360px;object-fit:cover;border-radius:10px;display:block;margin:18px 0}.message{font:17px/1.8 Arial,sans-serif;color:#5e655f;white-space:pre-wrap}.recipient{font:700 12px Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#879186;margin-top:8px}.audio-bar{margin-top:28px;padding:14px 16px;border-radius:10px;border:1px solid #e4decb;background:#faf7ef;font-family:Arial,sans-serif;display:flex;flex-direction:column;gap:10px}.audio-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.audio-btn{border:1px solid #cfc8b5;background:#fff;color:#21483d;font:700 12px Arial,sans-serif;padding:8px 13px;border-radius:8px;cursor:pointer}.audio-btn.primary{background:#21483d;border-color:#21483d;color:#fffdf6}.audio-label{font-size:13px;font-weight:700;color:#25362d;flex:1 1 auto}.vol-wrap{display:inline-flex;align-items:center;gap:6px;font-size:11px;color:#5d685f}.vol-wrap input{width:84px;accent-color:#21483d}.audio-credit,.audio-hint{margin:0;font-size:11.5px;color:#667067;line-height:1.45}.footer{margin-top:40px;color:#9a8057;font:700 11px Arial,sans-serif;letter-spacing:.15em}</style><main class="card"><div class="eyebrow">A Year of Us · ${escapeHtml(typeLabelText)}</div><div class="recipient">For ${escapeHtml(item.recipient)}</div><h1 class="title">${escapeHtml(item.title)}</h1>${safePhoto}<p class="message">${escapeHtml(item.message)}</p>${audioBarHtml}<div class="footer">EVERY MOMENT. EVERY PERSON.</div></main>${audioScriptHtml}</html>`;
}
